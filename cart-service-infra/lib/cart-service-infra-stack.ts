import * as lambda from 'aws-cdk-lib/aws-lambda';
import { aws_apigateway as apigateway } from 'aws-cdk-lib';
import { Stack, StackProps } from 'aws-cdk-lib';
import { Construct } from 'constructs';
import * as cdk from 'aws-cdk-lib';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as rds from 'aws-cdk-lib/aws-rds';
import * as path from 'path';

export class CartServiceInfraStack extends Stack {
  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);

    // ------------------------------------------------------------
    //  VPC
    // ------------------------------------------------------------
    const vpc = new ec2.Vpc(this, 'CartServiceVpc', {
      maxAzs: 2,
      natGateways: 1,
    });

    // ------------------------------------------------------------
    //  Lambda Security Group
    // ------------------------------------------------------------
    const lambdaSG = new ec2.SecurityGroup(this, 'LambdaSG', {
      vpc,
      allowAllOutbound: true,
    });

    // ------------------------------------------------------------
    //  RDS Security Group
    // ------------------------------------------------------------
    const rdsSG = new ec2.SecurityGroup(this, 'RDSSG', {
      vpc,
      allowAllOutbound: true,
    });

    // Allow Lambda → RDS traffic
    rdsSG.addIngressRule(lambdaSG, ec2.Port.tcp(5432));

    // ------------------------------------------------------------
    //  RDS PostgreSQL Instance
    // ------------------------------------------------------------
    const dbInstance = new rds.DatabaseInstance(this, 'CartServiceDB', {
      engine: rds.DatabaseInstanceEngine.postgres({
        version: rds.PostgresEngineVersion.VER_15,
      }),
      instanceType: ec2.InstanceType.of(
        ec2.InstanceClass.T3,
        ec2.InstanceSize.MICRO,
      ),
      vpc,
      vpcSubnets: { subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS },
      allocatedStorage: 20,
      multiAz: false,
      publiclyAccessible: false,
      credentials: rds.Credentials.fromGeneratedSecret('postgres'),
      databaseName: 'cartdb',
      securityGroups: [rdsSG],
    });

    // Extract DB values
    const dbHost = dbInstance.instanceEndpoint.hostname;
    const dbSecret = dbInstance.secret!; // stores username + password

    // ------------------------------------------------------------
    //  Lambda Function
    // ------------------------------------------------------------
    const cartServiceLambda = new lambda.Function(this, 'CartServiceLambda', {
      runtime: lambda.Runtime.NODEJS_18_X,
      handler: 'lambda.handler', // dist/lambda.js → handler()
      code: lambda.Code.fromAsset(
        path.join(__dirname, '../../dist'), // correct path to compiled nest build
      ),
      memorySize: 1024,
      timeout: cdk.Duration.seconds(20),
      vpc,
      securityGroups: [lambdaSG],
      environment: {
        DB_HOST: dbHost,
        DB_PORT: '5432',
        DB_USER: dbSecret.secretValueFromJson('username').unsafeUnwrap(),
        DB_PASSWORD: dbSecret.secretValueFromJson('password').unsafeUnwrap(),
        DB_NAME: 'cartdb',
      },
    });

    // Lambda can read RDS password
    dbSecret.grantRead(cartServiceLambda);

    // ------------------------------------------------------------
    //  API Gateway
    // ------------------------------------------------------------
    const api = new apigateway.RestApi(this, 'CartServiceApi', {
      restApiName: 'Cart Service API',
    });

    api.root.addProxy({
      defaultIntegration: new apigateway.LambdaIntegration(cartServiceLambda),
    });
  }
}
