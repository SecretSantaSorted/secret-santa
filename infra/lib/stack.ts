import {
  CfnOutput, Duration, RemovalPolicy, Stack, type StackProps,
  aws_apigatewayv2 as gateway, aws_cognito as cognito,
  aws_dynamodb as ddb, aws_iam as iam, aws_lambda as lambda, aws_logs as logs,
} from 'aws-cdk-lib';
import type { Construct } from 'constructs';
import { withLambdaBundle } from './bundle.ts';
import { validateConfig } from './config.ts';

interface Props extends StackProps {
  webOrigin: string;
  domainPrefix: string;
}

export class SecretSantaStack extends Stack {
  constructor(scope: Construct, id: string, props: Props) {
    super(scope, id, props);
    const { webOrigin, domainPrefix, callback } = validateConfig(props.webOrigin, props.domainPrefix);

    const pool = new cognito.UserPool(this, 'People', {
      featurePlan: cognito.FeaturePlan.ESSENTIALS,
      selfSignUpEnabled: true,
      signInAliases: { email: true },
      signInCaseSensitive: false,
      standardAttributes: { email: { required: true, mutable: true } },
      autoVerify: { email: true },
      keepOriginal: { email: true },
      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
      mfa: cognito.Mfa.OPTIONAL,
      mfaSecondFactor: { sms: false, otp: true },
      passwordPolicy: {
        minLength: 12,
        requireLowercase: true, requireUppercase: true, requireDigits: true, requireSymbols: false,
      },
      removalPolicy: RemovalPolicy.RETAIN,
    });
    const domain = pool.addDomain('Login', {
      cognitoDomain: { domainPrefix },
      managedLoginVersion: cognito.ManagedLoginVersion.NEWER_MANAGED_LOGIN,
    });
    const client = new cognito.CfnUserPoolClient(this, 'WebClient', {
      userPoolId: pool.userPoolId,
      generateSecret: false,
      supportedIdentityProviders: ['COGNITO'],
      allowedOAuthFlowsUserPoolClient: true,
      allowedOAuthFlows: ['code'],
      allowedOAuthScopes: ['openid', 'email', 'profile'],
      explicitAuthFlows: ['ALLOW_REFRESH_TOKEN_AUTH'],
      preventUserExistenceErrors: 'ENABLED',
      enableTokenRevocation: true,
      readAttributes: ['email', 'email_verified'],
      writeAttributes: ['email'],
      callbackUrLs: [callback],
      logoutUrLs: [callback],
      accessTokenValidity: 30,
      idTokenValidity: 30,
      refreshTokenValidity: 1,
      tokenValidityUnits: { accessToken: 'minutes', idToken: 'minutes', refreshToken: 'days' },
    });
    // CloudFormation clients do not get the console's default managed-login
    // branding automatically. Without a style a valid /authorize can still fail.
    const branding = new cognito.CfnManagedLoginBranding(this, 'LoginBranding', {
      userPoolId: pool.userPoolId, clientId: client.ref, useCognitoProvidedValues: true,
    });
    branding.node.addDependency(domain);
    const issuer = pool.userPoolProviderUrl;

    const table = new ddb.Table(this, 'Exchanges', {
      partitionKey: { name: 'pk', type: ddb.AttributeType.STRING },
      sortKey: { name: 'sk', type: ddb.AttributeType.STRING },
      billingMode: ddb.BillingMode.PAY_PER_REQUEST,
      encryption: ddb.TableEncryption.AWS_MANAGED,
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true, recoveryPeriodInDays: 7 },
      timeToLiveAttribute: 'expiresAt',
      deletionProtection: true,
      removalPolicy: RemovalPolicy.RETAIN,
    });

    // A second line of defense. The API must not emit payloads in the first place.
    const logGroup = new logs.LogGroup(this, 'ApiLogs', {
      retention: logs.RetentionDays.TWO_WEEKS,
      removalPolicy: RemovalPolicy.DESTROY,
      dataProtectionPolicy: new logs.DataProtectionPolicy({
        identifiers: [
          logs.DataIdentifier.EMAILADDRESS, logs.DataIdentifier.AWSSECRETKEY,
          new logs.CustomDataIdentifier('SantaJwt', 'eyJ[A-Za-z0-9_-]+[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]+'),
        ],
      }),
    });
    const role = new iam.Role(this, 'ApiRole', {
      assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
    });
    role.addToPolicy(new iam.PolicyStatement({
      actions: ['logs:CreateLogStream', 'logs:PutLogEvents'], resources: [logGroup.logGroupArn],
    }));
    role.addToPolicy(new iam.PolicyStatement({
      actions: ['dynamodb:GetItem', 'dynamodb:Query', 'dynamodb:BatchGetItem'], resources: [table.tableArn],
    }));
    // DynamoDB authorizes each constituent item, not a TransactWriteItems IAM action.
    role.addToPolicy(new iam.PolicyStatement({
      actions: ['dynamodb:PutItem', 'dynamodb:DeleteItem'], resources: [table.tableArn],
      conditions: { 'ForAnyValue:StringEquals': { 'dynamodb:EnclosingOperation': ['TransactWriteItems'] } },
    }));

    const handler = withLambdaBundle(folder => new lambda.Function(this, 'ExchangeApi', {
      role,
      code: lambda.Code.fromAsset(folder),
      handler: 'index.handler',
      runtime: lambda.Runtime.NODEJS_24_X,
      architecture: lambda.Architecture.ARM_64,
      memorySize: 512,
      timeout: Duration.seconds(15),
      environment: { TABLE_NAME: table.tableName, COGNITO_CLIENT_ID: client.ref, COGNITO_ISSUER: issuer },
      logGroup,
      loggingFormat: lambda.LoggingFormat.JSON,
      applicationLogLevelV2: lambda.ApplicationLogLevel.ERROR,
      systemLogLevelV2: lambda.SystemLogLevel.WARN,
    }));

    const api = new gateway.HttpApi(this, 'Http', {
      corsPreflight: {
        allowOrigins: [webOrigin],
        allowMethods: [gateway.CorsHttpMethod.GET, gateway.CorsHttpMethod.POST, gateway.CorsHttpMethod.OPTIONS],
        allowHeaders: ['Authorization', 'Content-Type', 'Cache-Control', 'Pragma'],
        maxAge: Duration.minutes(5),
      },
      createDefaultStage: false,
    });
    new gateway.HttpStage(this, 'PublicStage', {
      httpApi: api, autoDeploy: true,
      throttle: { rateLimit: 30, burstLimit: 60 },
      // No API Gateway access logs: query strings, headers and payloads stay out of the logs.
    });
    const authorizer = new gateway.CfnAuthorizer(this, 'AccessToken', {
      apiId: api.apiId, authorizerType: 'JWT', name: 'CognitoAccessToken',
      identitySource: ['$request.header.Authorization'],
      jwtConfiguration: { issuer, audience: [client.ref] },
    });
    const integration = new gateway.CfnIntegration(this, 'ApiIntegration', {
      apiId: api.apiId, integrationType: 'AWS_PROXY',
      integrationUri: handler.functionArn, payloadFormatVersion: '2.0',
    });
    for (const method of ['GET', 'POST']) {
      new gateway.CfnRoute(this, method + 'Route', {
        apiId: api.apiId, routeKey: method + ' /api/{proxy+}',
        authorizationType: 'JWT', authorizerId: authorizer.ref, authorizationScopes: ['openid'],
        target: 'integrations/' + integration.ref,
      });
      // Lambda evaluates the actual path. Do not use a literal {proxy+} in
      // its source ARN; restrict the wildcard to descendants of /api/ only.
      handler.addPermission(method + 'Permission', {
        principal: new iam.ServicePrincipal('apigateway.amazonaws.com'),
        sourceArn: api.arnForExecuteApi(method, '/api/*', '$default'),
      });
    }

    new CfnOutput(this, 'WebOrigin', { value: webOrigin });
    new CfnOutput(this, 'ApiUrl', { value: api.apiEndpoint });
    new CfnOutput(this, 'CognitoDomain', { value: domain.baseUrl() });
    new CfnOutput(this, 'CognitoClientId', { value: client.ref });
    new CfnOutput(this, 'UserPoolId', { value: pool.userPoolId });
    new CfnOutput(this, 'TableName', { value: table.tableName });
    new CfnOutput(this, 'LogGroup', { value: logGroup.logGroupName });
  }
}
