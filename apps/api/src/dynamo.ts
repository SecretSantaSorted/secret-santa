import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  BatchGetCommand, DynamoDBDocumentClient, GetCommand, QueryCommand, TransactWriteCommand,
} from '@aws-sdk/lib-dynamodb';
import type { TransactWriteCommandInput } from '@aws-sdk/lib-dynamodb';
import { setTimeout as delay } from 'node:timers/promises';
import { conflict, Problem } from './errors.ts';
import { encodeState, expired, PAGE_SIZE } from './store.ts';
import type { Page, Store } from './store.ts';
import type { State } from './model.ts';
import { ID } from './validation.ts';

const exchangeKey = (id: string) => ({pk:'EX#' + id, sk:'STATE'});
const userKey = (subject: string, id: string) => ({pk:'USER#' + subject, sk:'EX#' + id});
const subjects = (state?: State) => new Set(state?.members.map(m => m.subject) ?? []);

/** Discard expired data on the read path; DynamoDB TTL deletion is asynchronous. */
function decode(item?: Record<string, unknown>) {
  if (!item) return undefined;
  if (typeof item.payload !== 'string') throw new Error('Incomplete record.');
  const state = JSON.parse(item.payload) as State;
  if (exchangeKey(state.id).pk !== item.pk || state.version !== item.version || state.expiresAt !== item.expiresAt) {
    throw new Error('Inconsistent record.');
  }
  return expired(state) ? undefined : state;
}

export class DynamoStore implements Store {
  #client: DynamoDBDocumentClient;
  #table: string;

  constructor(table: string, client = DynamoDBDocumentClient.from(new DynamoDBClient({}))) {
    this.#table = table;
    this.#client = client;
  }

  async read(id: string) {
    const result = await this.#client.send(new GetCommand({
      TableName: this.#table, Key: exchangeKey(id), ConsistentRead: true,
    }));
    return decode(result.Item);
  }

  async list(subject: string, cursor?: string): Promise<Page> {
    // Query this exact subject's pointers only. Membership is checked again
    // on the returned state rather than relying on a potentially stale pointer.
    const result = await this.#client.send(new QueryCommand({
      TableName: this.#table,
      KeyConditionExpression: 'pk = :user AND begins_with(sk, :prefix)',
      FilterExpression: 'expiresAt > :now',
      ExpressionAttributeValues: {
        ':user': 'USER#' + subject, ':prefix': 'EX#', ':now': Math.floor(Date.now() / 1000),
      },
      ConsistentRead: true, Limit: PAGE_SIZE,
      ...(cursor ? {ExclusiveStartKey:userKey(subject, cursor)} : {}),
    }));
    const nextCursor = result.LastEvaluatedKey?.sk?.slice(3);
    const keys = (result.Items ?? []).map(item => item.sk.slice(3) as string).filter(id => ID.test(id));
    const byId = new Map<string, State>();
    let pending: Record<string, unknown>[] = keys.map(exchangeKey);
    for (let attempt = 0; pending.length && attempt < 5; attempt++) {
      if (attempt) await delay(20 * 2 ** attempt);
      const batch = await this.#client.send(new BatchGetCommand({
        RequestItems: { [this.#table]: {Keys:pending, ConsistentRead:true} },
      }));
      for (const item of batch.Responses?.[this.#table] ?? []) {
        const state = decode(item);
        if (state?.members.some(m => m.subject === subject)) byId.set(state.id, state);
      }
      pending = batch.UnprocessedKeys?.[this.#table]?.Keys ?? [];
    }
    if (pending.length) throw new Problem(503, 'BUSY', 'Could not load all your exchanges. Please retry.');
    return {
      states: keys.flatMap(id => byId.get(id) ?? []),
      ...(nextCursor ? {nextCursor} : {}),
    };
  }

  async commit(before: State | undefined, after: State | undefined) {
    const table = this.#table;
    const id = (before ?? after)!.id;
    const prior = subjects(before);
    const next = subjects(after);
    const condition = before ? {
      ConditionExpression: '#revision = :revision AND expiresAt > :now',
      ExpressionAttributeNames: {'#revision': 'version'},
      ExpressionAttributeValues: {':revision':before.version, ':now':Math.floor(Date.now() / 1000)},
    } : {ConditionExpression:'attribute_not_exists(pk)'};

    // The exchange and all affected membership pointers form ONE atomic write.
    // Unchanged membership needs no index writes. A full delete is <=32 operations.
    const writes: NonNullable<TransactWriteCommandInput['TransactItems']> = [];
    if (after) {
      const payload = encodeState(after);
      writes.push({Put:{
        TableName:table,
        Item:{...exchangeKey(id), version:after.version, expiresAt:after.expiresAt, payload},
        ...condition,
      }});
      for (const subject of next) {
        if (!prior.has(subject)) writes.push({Put:{
          TableName:table, Item:{...userKey(subject,id), expiresAt:after.expiresAt},
        }});
      }
    } else {
      writes.push({Delete:{TableName:table, Key:exchangeKey(id), ...condition}});
    }
    for (const subject of prior) {
      if (!next.has(subject)) writes.push({Delete:{TableName:table, Key:userKey(subject,id)}});
    }
    try {
      await this.#client.send(new TransactWriteCommand({TransactItems:writes}));
    } catch (error) {
      if (error instanceof Error && ['ConditionalCheckFailedException','TransactionConflictException'].includes(error.name)) conflict();
      if (error instanceof Error && error.name === 'TransactionCanceledException') {
        const reasons = (error as {CancellationReasons?: {Code?: string}[]}).CancellationReasons;
        if (!reasons || reasons.some(r => r.Code === 'ConditionalCheckFailed' || r.Code === 'TransactionConflict')) conflict();
      }
      throw error; // sanitized by the HTTP boundary
    }
  }
}
