import { Handler } from 'aws-lambda';
import serverlessExpress from '@vendia/serverless-express';
import { bootstrapServer } from './main';

let cachedServer: any;

export const handler: Handler = async (event, context) => {
  if (!cachedServer) {
    const app = await bootstrapServer();
    cachedServer = serverlessExpress({ app });
  }

  return cachedServer.proxy(event, context);
};
