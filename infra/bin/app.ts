import { App } from 'aws-cdk-lib';
import { SecretSantaStack } from '../lib/stack.ts';

const app = new App();
new SecretSantaStack(app, 'SecretSantaSolved', {
  description: 'Private Secret Santa exchange API and identity service',
  webOrigin: app.node.tryGetContext('webOrigin'),
  domainPrefix: app.node.tryGetContext('domainPrefix'),
});
app.synth();
