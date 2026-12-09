// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
// "Prepare a runtime" CloudFormation generator (the deploy wizard's runtime flows): turns what the user typed into the parameter file, the commands and
// the console links for the reference provisioning script (deploy/agentcore-bridge/deployment/provision.sh). Pure
// functions only: the app never calls AWS and never holds AWS credentials; the user runs everything in their own
// terminal, in their own account. The keys below are the script's PARAM_KEYS (tests/test_runner_and_params.py in
// deploy/agentcore-bridge checks that this list, the script, provision.env.example and DEPLOY.md agree).

import { INSTANCE_TYPE_PATTERN } from './instanceType.ts'

export type CfnPlatform = 'ec2' | 'agentcore'

/** Every key the generated JSON holds, in the script's order (provision.sh PARAM_KEYS without STATE_FILE). */
export const CFN_PARAM_KEYS = [
  'PLATFORM', 'AWS_PROFILE', 'REGION', 'EXPECTED_ACCOUNT', 'EXPECTED_CALLER_ARN', 'OWNER_TAG', 'DEPLOYMENT_NAME',
  'PURPOSE', 'EXPIRES_DAYS', 'MULTICA_SERVER_URL', 'MULTICA_APP_URL', 'MULTICA_WORKSPACE_ID', 'SHARED_WITH',
  'MODEL_ID', 'FOUNDATION_MODEL_ID', 'VPC_ID', 'SUBNET_ID', 'VPC_DNS_CIDR',
  'MULTICA_API_SG_ID', 'MULTICA_API_PORT', 'INSTANCE_TYPE', 'PAT_SECRET_NAME', 'PAT_SECRET_ARN',
] as const
export type CfnKey = typeof CFN_PARAM_KEYS[number]

/** The file name every guide command uses. */
export const CFN_FILE = 'my-deploy.json'
/** The templates and scripts ship inside the app (deploy/agentcore-bridge, deploy/ec2-runner). provision.sh and stack A
 *  live in agentcore-bridge, so the EC2 runner path needs both folders and AgentCore only the first. The guide copies
 *  them out of the app directory first, as the from-zero guide does for deploy/multica-control-plane, so an app update
 *  never touches the user's files; every later command runs in the copy. */
export const CFN_DIRS: Record<CfnPlatform, string[]> = { ec2: ['agentcore-bridge', 'ec2-runner'], agentcore: ['agentcore-bridge'] }
export const CFN_WORK_DIR = '~/agent-space-deploy'
export const CFN_SCRIPT = 'agentcore-bridge/deployment/provision.sh'
// KIROCREW_HOME when set, else Kiro Crew's default data directory; apps/<id>/ is where Kiro Crew installs an app.
const APP_DEPLOY = '"${KIROCREW_HOME:-$HOME/.kiro/crew}/apps/agent-space-multica/deploy'
export function cfnGetFiles(platform: CfnPlatform): string {
  const sources = CFN_DIRS[platform].map((dir) => `${APP_DEPLOY}/${dir}"`).join(' ')
  return `mkdir -p ${CFN_WORK_DIR} && cp -R ${sources} ${CFN_WORK_DIR}/ && cd ${CFN_WORK_DIR}`
}

/** What the user fills in. Empty optional fields keep the script's default; empty required ones stay a placeholder. */
export type CfnFields = {
  awsProfile: string; region: string; expectedAccount: string; ownerTag: string
  deploymentName: string; purpose: string
  multicaServerUrl: string; workspaceId: string; sharedWith: string
  modelId: string; foundationModelId: string
  vpcId: string; subnetId: string; vpcDnsCidr: string; apiSgId: string; apiPort: string; instanceType: string
  /** Optional: what b3 prints, to keep in the file as well as in the script's state file. */
  patSecretArn: string
}

export const CFN_DEFAULTS: CfnFields = {
  awsProfile: '', region: '', expectedAccount: '', ownerTag: '', deploymentName: '', purpose: 'main',
  multicaServerUrl: '', workspaceId: '', sharedWith: 'none',
  modelId: '', foundationModelId: '',
  vpcId: '', subnetId: '', vpcDnsCidr: '', apiSgId: '', apiPort: '80', instanceType: '', patSecretArn: '',
}

/** The same patterns the templates use (stack-c-bridge.yaml / stack-runner.yaml), so a bad value is caught here. */
export const CFN_RULES: Partial<Record<keyof CfnFields, RegExp>> = {
  region: /^[a-z]{2}(-[a-z]+)+-[0-9]$/,
  expectedAccount: /^[0-9]{12}$/,
  deploymentName: /^[a-z0-9]([a-z0-9-]{0,18}[a-z0-9])?$/,
  purpose: /^[a-z0-9]([a-z0-9-]{0,18}[a-z0-9])?$/,
  multicaServerUrl: /^https?:\/\/[A-Za-z0-9.-]+(:[0-9]{1,5})?\/?$/,
  workspaceId: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
  sharedWith: /^none$|^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(,[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})*$/,
  modelId: /^[A-Za-z0-9.:_-]+$/,
  foundationModelId: /^[A-Za-z0-9.:_-]+$/,
  vpcId: /^vpc-[0-9a-f]{8,17}$/,
  subnetId: /^subnet-[0-9a-f]{8,17}$/,
  vpcDnsCidr: /^[0-9]{1,3}(\.[0-9]{1,3}){3}\/32$/,
  apiSgId: /^$|^sg-[0-9a-f]{8,17}$/,
  apiPort: /^[0-9]{1,5}$/,
  instanceType: INSTANCE_TYPE_PATTERN,
  patSecretArn: /^arn:aws[a-z-]*:secretsmanager:[a-z0-9-]+:[0-9]{12}:secret:.+$/,
}

/** Fields the user must fill; the others have a default or may stay empty. */
export const CFN_REQUIRED: (keyof CfnFields)[] = [
  'awsProfile', 'region', 'expectedAccount', 'ownerTag', 'deploymentName', 'purpose', 'multicaServerUrl',
  'workspaceId', 'modelId', 'foundationModelId', 'vpcId', 'subnetId', 'vpcDnsCidr',
]

/** The templates' own Default (stack-runner.yaml, stack-c-bridge.yaml); the user may type any x86_64 type instead. */
export const DEFAULT_INSTANCE_TYPE: Record<CfnPlatform, string> = { agentcore: 't3.small', ec2: 't3.medium' }

export function cfnDeviceName(platform: CfnPlatform, f: Pick<CfnFields, 'deploymentName' | 'purpose'>): string {
  return `${platform === 'ec2' ? 'ec2' : 'agentcore'}-${f.deploymentName || '<deployment>'}-rt-${f.purpose || '<purpose>'}`
}

export type CfnProblem = 'missing' | 'invalid' | 'loopback'

/** A loopback host (127.0.0.0/8, localhost, 0.0.0.0, [::1]) only exists on the machine itself: the runtime host is
 * another machine and can never reach it, e.g. the 127.0.0.1 of an SSM port forward. provision.sh refuses it too. */
export const LOOPBACK_URL = /^https?:\/\/(localhost(\.[A-Za-z0-9.-]*)?|127(\.[0-9]{1,3}){3}|0\.0\.0\.0|\[::1?\])(:[0-9]{1,5})?(\/.*)?$/i

/** Field -> problem, for everything that would make the script or the template refuse the file. */
export function cfnProblems(f: CfnFields): Partial<Record<keyof CfnFields, CfnProblem>> {
  const out: Partial<Record<keyof CfnFields, CfnProblem>> = {}
  for (const key of Object.keys(f) as (keyof CfnFields)[]) {
    const value = f[key].trim()
    if (!value) { if (CFN_REQUIRED.includes(key)) out[key] = 'missing'; continue }
    if (key === 'multicaServerUrl' && LOOPBACK_URL.test(value)) { out[key] = 'loopback'; continue }
    const rule = CFN_RULES[key]
    if (rule && !rule.test(value)) out[key] = 'invalid'
  }
  return out
}

const hold = (value: string, placeholder: string) => value.trim() || `<${placeholder}>`

/** The parameter file the script reads (same keys as provision.env.example). Missing required values stay
 * '<...>' placeholders: the script stops on them before any AWS call. */
export function cfnParams(platform: CfnPlatform, f: CfnFields): Record<CfnKey, string> {
  const name = f.deploymentName.trim(), purpose = f.purpose.trim() || 'main'
  return {
    PLATFORM: platform,
    AWS_PROFILE: hold(f.awsProfile, 'aws-profile'),
    REGION: hold(f.region, 'region'),
    EXPECTED_ACCOUNT: hold(f.expectedAccount, 'account-id'),
    EXPECTED_CALLER_ARN: '',
    OWNER_TAG: hold(f.ownerTag, 'owner-tag'),
    DEPLOYMENT_NAME: hold(name, 'deployment-name'),
    PURPOSE: purpose,
    EXPIRES_DAYS: '30',
    MULTICA_SERVER_URL: hold(f.multicaServerUrl, 'multica-url'),
    MULTICA_APP_URL: '',
    MULTICA_WORKSPACE_ID: hold(f.workspaceId, 'workspace-id'),
    SHARED_WITH: f.sharedWith.trim() || 'none',
    MODEL_ID: hold(f.modelId, 'inference-profile-id'),
    FOUNDATION_MODEL_ID: hold(f.foundationModelId, 'foundation-model-id'),
    VPC_ID: hold(f.vpcId, 'vpc-id'),
    SUBNET_ID: hold(f.subnetId, 'subnet-id'),
    VPC_DNS_CIDR: hold(f.vpcDnsCidr, 'vpc-dns-ip/32'),
    MULTICA_API_SG_ID: f.apiSgId.trim(),
    MULTICA_API_PORT: f.apiPort.trim() || '80',
    INSTANCE_TYPE: f.instanceType.trim() || DEFAULT_INSTANCE_TYPE[platform],
    PAT_SECRET_NAME: `asx/${platform}/${name || '<deployment-name>'}-${purpose}/owner-pat`,
    PAT_SECRET_ARN: f.patSecretArn.trim(),
  }
}

export function cfnJson(platform: CfnPlatform, f: CfnFields): string {
  return JSON.stringify(cfnParams(platform, f), null, 2) + '\n'
}

export type CfnCommand = { key: string; command: string }

/** The commands, in order (deploy is the one-go form of a, b3, b and c); every AWS call uses the profile in the file
 * (AWS_PROFILE) and nothing else. */
export function cfnCommands(platform: CfnPlatform, f: Pick<CfnFields, 'awsProfile'>): CfnCommand[] {
  const run = (step: string) => `bash ${CFN_SCRIPT} ${CFN_FILE} ${step}`
  return [
    { key: 'getFiles', command: cfnGetFiles(platform) },
    { key: 'whoami', command: `aws sts get-caller-identity --profile ${f.awsProfile.trim() || '<aws-profile>'}` },
    { key: 'check', command: run('check') },
    { key: 'deploy', command: run('deploy') },
    { key: 'a', command: run('a') },
    { key: 'b3', command: run('b3') },
    ...(platform === 'agentcore' ? [{ key: 'b', command: run('b') }] : []),
    { key: 'c', command: run('c') },
    { key: 'net', command: run('net') },
    { key: 'verify', command: run('verify') },
    { key: 'cleanup', command: run('cleanup') },
  ]
}

export type CfnLink = { key: 'stacks' | 'create' | 'secrets' | 'models' | 'subnets'; url: string }

/** Console pages for the region: the stack list (to watch the script's stacks), the create page (for the manual
 * route: upload the template file and type the same parameters), Secrets Manager, Bedrock's inference profiles and the
 * VPC subnets. A quick-create link would need the template at an S3 URL, which this guide does not publish. */
export function cfnConsoleLinks(f: Pick<CfnFields, 'region'>): CfnLink[] {
  const region = CFN_RULES.region!.test(f.region.trim()) ? f.region.trim() : ''
  if (!region) return []
  const base = `https://${region}.console.aws.amazon.com`
  return [
    { key: 'stacks', url: `${base}/cloudformation/home?region=${region}#/stacks?filteringText=asx-acd-` },
    { key: 'create', url: `${base}/cloudformation/home?region=${region}#/stacks/create` },
    { key: 'secrets', url: `${base}/secretsmanager/listsecrets?region=${region}` },
    { key: 'models', url: `${base}/bedrock/home?region=${region}#/inference-profiles` },
    { key: 'subnets', url: `${base}/vpcconsole/home?region=${region}#subnets:` },
  ]
}
