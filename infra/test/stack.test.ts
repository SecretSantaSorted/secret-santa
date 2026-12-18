import assert from 'node:assert/strict';
import { test } from 'node:test';
import { App } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { validateConfig } from '../lib/config.ts';
import { SecretSantaStack } from '../lib/stack.ts';

const origin = 'https://main.example.com';
const prefix = 'winter-demo-test-773';
const app = new App({ autoSynth: false, analyticsReporting: false });
const stack = new SecretSantaStack(app, 'SecretSantaSolved', { webOrigin: origin, domainPrefix: prefix });
const template = Template.fromStack(stack);

test('only a single fully specified TLS origin and a legal domain prefix are accepted', () => {
  assert.equal(validateConfig(origin, prefix).callback, origin + '/exchange/');
  for (const invalid of [
    undefined, '*', 'http://example.org', 'https://*.example.org', 'https://a@b.com',
    'https://a.b:8080', origin + '/', origin + '?x=1', origin + '/exchange/', origin + '#x',
  ]) assert.throws(() => validateConfig(invalid, prefix), /webOrigin/);
  for (const invalid of [undefined, '', 'UPPERCASE', 'aws-santa', 'cognito', '-santa', 'bad.end', 'x'.repeat(64)]) {
    assert.throws(() => validateConfig(origin, invalid), /domainPrefix/);
  }
});

test('login is a branded, public OAuth code client with one callback and logout target', () => {
  template.hasResourceProperties('AWS::Cognito::UserPool', {
    UsernameAttributes: ['email'], AutoVerifiedAttributes: ['email'], UserPoolTier: 'ESSENTIALS',
  });
  template.hasResourceProperties('AWS::Cognito::UserPoolClient', {
    AllowedOAuthFlows: ['code'], GenerateSecret: false, EnableTokenRevocation: true,
    AllowedOAuthScopes: ['openid', 'email', 'profile'],
    CallbackURLs: [origin + '/exchange/'], LogoutURLs: [origin + '/exchange/'],
    ExplicitAuthFlows: ['ALLOW_REFRESH_TOKEN_AUTH'], AccessTokenValidity: 30,
  });
  template.hasResourceProperties('AWS::Cognito::UserPoolDomain', { ManagedLoginVersion: 2, Domain: prefix });
  template.hasResourceProperties('AWS::Cognito::ManagedLoginBranding', { UseCognitoProvidedValues: true });
});

test('no open route or direct Lambda URL; the API requires a scoped JWT on every method', () => {
  template.resourceCountIs('AWS::Lambda::Url', 0);
  template.resourceCountIs('AWS::ApiGatewayV2::Route', 2);
  const grants = Object.values(template.findResources('AWS::Lambda::Permission'));
  assert.equal(grants.length, 2);
  for (const method of ['GET', 'POST']) {
    assert.ok(grants.some(grant => grant.Properties.Principal === 'apigateway.amazonaws.com' &&
      JSON.stringify(grant.Properties.SourceArn).includes('/$default/' + method + '/api/*')));
  }
  for (const method of ['GET', 'POST']) {
    template.hasResourceProperties('AWS::ApiGatewayV2::Route', {
      RouteKey: method + ' /api/{proxy+}', AuthorizationType: 'JWT',
      AuthorizationScopes: ['openid'], AuthorizerId: Match.anyValue(),
    });
  }
  template.hasResourceProperties('AWS::ApiGatewayV2::Api', {
    ProtocolType: 'HTTP', CorsConfiguration: {
      AllowOrigins: [origin], AllowHeaders: Match.arrayWith(['Authorization', 'Content-Type']),
    },
  });
  template.hasResourceProperties('AWS::ApiGatewayV2::Authorizer', {
    AuthorizerType: 'JWT', IdentitySource: ['$request.header.Authorization'],
    JwtConfiguration: { Audience: Match.anyValue(), Issuer: Match.anyValue() },
  });
  template.hasResourceProperties('AWS::ApiGatewayV2::Stage', {
    StageName: '$default', AccessLogSettings: Match.absent(),
    DefaultRouteSettings: { ThrottlingRateLimit: 30, ThrottlingBurstLimit: 60 },
  });
  template.hasResourceProperties('AWS::ApiGatewayV2::Integration', {
    IntegrationType: 'AWS_PROXY', PayloadFormatVersion: '2.0',
  });
});

test('one retained encrypted table with expiry and point-in-time backups', () => {
  template.resourceCountIs('AWS::DynamoDB::Table', 1);
  template.hasResource('AWS::DynamoDB::Table', {
    DeletionPolicy: 'Retain', UpdateReplacePolicy: 'Retain',
    Properties: {
      KeySchema: [{ AttributeName: 'pk', KeyType: 'HASH' }, { AttributeName: 'sk', KeyType: 'RANGE' }],
      BillingMode: 'PAY_PER_REQUEST', DeletionProtectionEnabled: true,
      SSESpecification: { SSEEnabled: true },
      PointInTimeRecoverySpecification: { PointInTimeRecoveryEnabled: true, RecoveryPeriodInDays: 7 },
      TimeToLiveSpecification: { AttributeName: 'expiresAt', Enabled: true },
    },
  });
});

test('scoped runtime permissions permit transactional writes only and no scan', () => {
  const table = Object.keys(template.findResources('AWS::DynamoDB::Table'))[0];
  template.hasResourceProperties('AWS::IAM::Role', { ManagedPolicyArns: Match.absent() });
  const statements = Object.values(template.findResources('AWS::IAM::Policy'))
    .flatMap(resource => resource.Properties.PolicyDocument.Statement);
  const actions = statements.flatMap(statement => [statement.Action].flat()).sort();
  assert.deepEqual(actions, [
    'dynamodb:BatchGetItem', 'dynamodb:DeleteItem', 'dynamodb:GetItem', 'dynamodb:PutItem', 'dynamodb:Query',
    'logs:CreateLogStream', 'logs:PutLogEvents',
  ]);
  for (const statement of statements) {
    assert.notEqual(statement.Resource, '*');
    const granted: string[] = [statement.Action].flat();
    if (granted.some(action => action.startsWith('dynamodb:'))) {
      assert.deepEqual(statement.Resource, { 'Fn::GetAtt': [table, 'Arn'] });
    }
    if (granted.some(action => /PutItem|DeleteItem/.test(action))) {
      assert.deepEqual(statement.Condition['ForAnyValue:StringEquals']['dynamodb:EnclosingOperation'], ['TransactWriteItems']);
    }
  }
});

test('Node 24 production handler references table and JWT issuer, with private, finite logs', () => {
  template.resourceCountIs('AWS::Lambda::Function', 1);
  template.hasResourceProperties('AWS::Lambda::Function', {
    Runtime: 'nodejs24.x', Handler: 'index.handler',
    LoggingConfig: { LogFormat: 'JSON', ApplicationLogLevel: 'ERROR', SystemLogLevel: 'WARN' },
    Environment: { Variables: Match.objectEquals({
      TABLE_NAME: Match.anyValue(), COGNITO_ISSUER: Match.anyValue(), COGNITO_CLIENT_ID: Match.anyValue(),
    }) },
  });
  template.hasResourceProperties('AWS::Logs::LogGroup', {
    RetentionInDays: 14, DataProtectionPolicy: Match.anyValue(),
  });
});
