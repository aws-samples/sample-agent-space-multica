// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
// The step-by-step deploy wizard: four flows in one full-page dialog. Pure data and functions only; the page is
// DeployWizard.tsx (this file is wizardPlan.ts, not deployWizard.ts, so the two never clash on a case-insensitive
// disk). The app never calls AWS and holds no AWS credentials: every step either asks for a few values, or shows one
// command the user runs in their own terminal with their own --profile, or one console link. The parameter
// files and commands come from fromZeroPlan.ts (Multica control plane) and cfnGuide.ts (runtimes), unchanged, so the
// wizard writes exactly what the one-page guides it replaces wrote (tests/deploywizard.test.ts compares them).
import {
  CFN_FILE, CFN_WORK_DIR, CFN_DEFAULTS, cfnCommands, cfnConsoleLinks, cfnDeviceName, cfnJson, cfnProblems,
  DEFAULT_INSTANCE_TYPE, type CfnFields, type CfnPlatform,
} from './cfnGuide.ts'
import { DEFAULT_INPUT, PARAM_FILE_NAME, WORK_DIR, commands, connectValues, consoleUrl, parameterFile, problems as multicaProblems, type FromZeroInput } from './fromZeroPlan.ts'
import { isArmInstanceType } from './instanceType.ts'

export type FlowId = 'private' | 'public' | 'ec2' | 'agentcore'
export const FLOWS: readonly FlowId[] = ['private', 'public', 'ec2', 'agentcore']
export const isMulticaFlow = (flow: FlowId): flow is 'private' | 'public' => flow === 'private' || flow === 'public'
export const platformOf = (flow: FlowId): CfnPlatform => (flow === 'agentcore' ? 'agentcore' : 'ec2')

export type Stage = 'prepare' | 'fill' | 'deploy' | 'live' | 'verify' | 'connect'
/** Where the user does the step; shown as a small tag on each step. */
export type Where = 'app' | 'terminal' | 'web' | 'console' | 'dns'

export type StepId =
  | 'what' | 'c1' | 'c2' | 'c3'
  | 'mName' | 'mDomain' | 'mCert' | 'mCidrs' | 'mSmtp' | 'mSize' | 'mFiles' | 'mParams' | 'mDeploy' | 'mDnsPoint' | 'mDnsWait'
  | 'mVerify' | 'mInstanceId' | 'mForward' | 'mLogin' | 'mWorkspace'
  | 'rOwner' | 'rMultica' | 'rShare' | 'rNames' | 'rModel' | 'rNetwork' | 'rEntry' | 'rSize' | 'rFiles' | 'rCheck'
  | 'rA' | 'rB3' | 'rB' | 'rC' | 'rNet' | 'rVerify'

/** Every value the wizard asks for. There is no field for a token, a PAT, a sign-in code, a password or an AWS key:
 *  the owner PAT is typed into provision.sh b3 (hidden) and the SMTP password lives in Secrets Manager. */
export type FieldId =
  | 'profile' | 'region' | 'account'
  | 'deploymentName' | 'adminEmail' | 'instanceType' | 'domainName' | 'certificateArn' | 'allowedCidrs' | 'noWafOk'
  | 'smtpHost' | 'smtpPort' | 'smtpUsername' | 'smtpFromEmail' | 'smtpPasswordSecretArn' | 'instanceId' | 'workspaceId'
  | 'multicaServerUrl' | 'sharedWith' | 'purpose' | 'ownerTag' | 'modelId' | 'foundationModelId'
  | 'vpcId' | 'subnetId' | 'vpcDnsCidr' | 'entry' | 'apiSgId' | 'apiPort' | 'patSecretArn'
export type Values = Partial<Record<FieldId, string>>

export interface StepDef {
  id: StepId
  stage: Stage
  where: Where
  /** A form step: "Next" waits until these are valid. Any other step never blocks "Next". */
  fields?: FieldId[]
  /** C1-C3: done once, then marked done in every other flow. */
  common?: true
}

const COMMON: StepDef[] = [
  { id: 'c1', stage: 'prepare', where: 'terminal', common: true },
  { id: 'c2', stage: 'prepare', where: 'terminal', fields: ['profile', 'region'], common: true },
  { id: 'c3', stage: 'prepare', where: 'terminal', fields: ['account'], common: true },
]
export type CommonStep = 'c1' | 'c2' | 'c3'
export const COMMON_STEPS: readonly CommonStep[] = ['c1', 'c2', 'c3']

const step = (id: StepId, stage: Stage, where: Where, fields?: FieldId[]): StepDef => (fields ? { id, stage, where, fields } : { id, stage, where })

const MULTICA_FILL = [step('mName', 'fill', 'app', ['deploymentName', 'adminEmail'])]
const MULTICA_DEPLOY = [
  step('mSize', 'fill', 'app', ['instanceType']),
  step('mFiles', 'deploy', 'terminal'), step('mParams', 'deploy', 'app'), step('mDeploy', 'deploy', 'terminal'),
]
const RUNTIME_FILL = [
  step('rOwner', 'prepare', 'web'),
  step('rMultica', 'fill', 'app', ['multicaServerUrl', 'workspaceId']), step('rShare', 'fill', 'app', ['sharedWith']),
  step('rNames', 'fill', 'app', ['deploymentName', 'purpose', 'ownerTag']), step('rModel', 'fill', 'console', ['modelId', 'foundationModelId']),
  step('rNetwork', 'fill', 'console', ['vpcId', 'subnetId', 'vpcDnsCidr']), step('rEntry', 'fill', 'app', ['entry', 'apiSgId', 'apiPort']),
  step('rSize', 'fill', 'app', ['instanceType']),
  step('rFiles', 'deploy', 'terminal'), step('rCheck', 'deploy', 'terminal'), step('rA', 'deploy', 'terminal'),
  step('rB3', 'deploy', 'terminal', ['patSecretArn']),
]
const RUNTIME_END = [step('rC', 'deploy', 'terminal'), step('rNet', 'live', 'terminal'), step('rVerify', 'verify', 'terminal')]

export const FLOW_STEPS: Record<FlowId, StepDef[]> = {
  private: [step('what', 'prepare', 'app'), ...COMMON, ...MULTICA_FILL, ...MULTICA_DEPLOY,
    step('mVerify', 'verify', 'terminal'), step('mInstanceId', 'connect', 'terminal', ['instanceId']), step('mForward', 'connect', 'terminal'),
    step('mLogin', 'connect', 'web'), step('mWorkspace', 'connect', 'web', ['workspaceId'])],
  public: [step('what', 'prepare', 'app'), ...COMMON, ...MULTICA_FILL,
    step('mDomain', 'fill', 'app', ['domainName']), step('mCert', 'fill', 'console', ['certificateArn']),
    step('mCidrs', 'fill', 'app', ['allowedCidrs', 'noWafOk']),
    step('mSmtp', 'fill', 'console', ['smtpHost', 'smtpPort', 'smtpUsername', 'smtpFromEmail', 'smtpPasswordSecretArn']),
    ...MULTICA_DEPLOY,
    step('mDnsPoint', 'live', 'dns'), step('mDnsWait', 'live', 'web'), step('mVerify', 'verify', 'terminal'),
    step('mLogin', 'connect', 'web'), step('mWorkspace', 'connect', 'web', ['workspaceId'])],
  ec2: [step('what', 'prepare', 'app'), ...COMMON, ...RUNTIME_FILL, ...RUNTIME_END],
  agentcore: [step('what', 'prepare', 'app'), ...COMMON, ...RUNTIME_FILL, step('rB', 'deploy', 'terminal'), ...RUNTIME_END],
}

/** The toast region (aria-live): left out of inert, so a toast raised while the wizard is open is still read out. */
export const LIVE_REGION_CLASS = 'ms-toasts'

/** The app nodes the open wizard makes inert: its siblings, except itself and the toast region. */
export function inertSiblings<T extends { classList: { contains(name: string): boolean } }>(siblings: readonly T[], self: T): T[] {
  return siblings.filter((el) => el !== self && !el.classList.contains(LIVE_REGION_CLASS))
}

/** The stages in the order the progress bar shows them; the finish screen is the last one. */
export function stagesOf(flow: FlowId): Stage[] {
  const seen: Stage[] = []
  for (const item of FLOW_STEPS[flow]) if (!seen.includes(item.stage)) seen.push(item.stage)
  return seen
}

export function defaultValues(flow: FlowId, seed: { multicaUrl?: string | null; workspaceId?: string | null } = {}): Values {
  if (isMulticaFlow(flow)) {
    const d = DEFAULT_INPUT
    return { profile: d.profile, region: d.region, account: '', deploymentName: d.deploymentName, adminEmail: d.adminEmail, instanceType: d.instanceType,
      domainName: '', certificateArn: '', allowedCidrs: '', noWafOk: '', smtpHost: '', smtpPort: d.smtpPort, smtpUsername: '', smtpFromEmail: '',
      smtpPasswordSecretArn: '', instanceId: '', workspaceId: '' }
  }
  const d = CFN_DEFAULTS
  return { profile: d.awsProfile, region: d.region || 'us-west-2', account: d.expectedAccount, ownerTag: d.ownerTag, deploymentName: d.deploymentName,
    purpose: d.purpose, multicaServerUrl: seed.multicaUrl ?? d.multicaServerUrl, workspaceId: seed.workspaceId ?? d.workspaceId, sharedWith: d.sharedWith,
    modelId: d.modelId, foundationModelId: d.foundationModelId, vpcId: d.vpcId, subnetId: d.subnetId, vpcDnsCidr: d.vpcDnsCidr,
    entry: 'https', apiSgId: d.apiSgId, apiPort: d.apiPort, instanceType: DEFAULT_INSTANCE_TYPE[platformOf(flow)], patSecretArn: d.patSecretArn }
}

const get = (values: Values, key: FieldId): string => (values[key] ?? '').trim()

/** The values as the Multica control-plane generator takes them (the flow decides the exposure). */
export function multicaInput(flow: 'private' | 'public', values: Values): FromZeroInput {
  const pub = flow === 'public'
  const only = (key: FieldId) => (pub ? get(values, key) : '')
  return {
    deploymentName: get(values, 'deploymentName'), adminEmail: get(values, 'adminEmail'), exposure: flow, region: get(values, 'region'),
    profile: get(values, 'profile'), instanceType: get(values, 'instanceType'), domainName: only('domainName'), certificateArn: only('certificateArn'),
    allowedCidrs: only('allowedCidrs'), smtpHost: only('smtpHost'), smtpPort: get(values, 'smtpPort') || DEFAULT_INPUT.smtpPort,
    smtpUsername: only('smtpUsername'), smtpFromEmail: only('smtpFromEmail'), smtpPasswordSecretArn: only('smtpPasswordSecretArn'),
  }
}

/** The values as the runtime generator takes them. Over public HTTPS there is no Multica-side security group. */
export function cfnFields(values: Values): CfnFields {
  const alb = get(values, 'entry') === 'alb'
  return {
    awsProfile: get(values, 'profile'), region: get(values, 'region'), expectedAccount: get(values, 'account'), ownerTag: get(values, 'ownerTag'),
    deploymentName: get(values, 'deploymentName'), purpose: get(values, 'purpose'), multicaServerUrl: get(values, 'multicaServerUrl'),
    workspaceId: get(values, 'workspaceId'), sharedWith: get(values, 'sharedWith'), modelId: get(values, 'modelId'),
    foundationModelId: get(values, 'foundationModelId'), vpcId: get(values, 'vpcId'), subnetId: get(values, 'subnetId'),
    vpcDnsCidr: get(values, 'vpcDnsCidr'), apiSgId: alb ? get(values, 'apiSgId') : '', apiPort: alb ? get(values, 'apiPort') : CFN_DEFAULTS.apiPort,
    instanceType: get(values, 'instanceType'), patSecretArn: get(values, 'patSecretArn'),
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const INSTANCE_ID = /^i-[0-9a-f]{8,17}$/
const ACCOUNT = /^[0-9]{12}$/
const CFN_KEY: Partial<Record<FieldId, keyof CfnFields>> = { profile: 'awsProfile', account: 'expectedAccount' }

/** Field -> problem code for the fields on this step; empty when "Next" may go on. Codes are copy keys (dw.problems). */
export function stepProblems(flow: FlowId, item: StepDef, values: Values): Partial<Record<FieldId, string>> {
  const out: Partial<Record<FieldId, string>> = {}
  if (!item.fields) return out
  let all: Partial<Record<string, string>>
  if (isMulticaFlow(flow)) {
    all = { ...multicaProblems(multicaInput(flow, values)) }
    const account = get(values, 'account')
    if (account && !ACCOUNT.test(account)) all.account = 'account'
    if (!INSTANCE_ID.test(get(values, 'instanceId'))) all.instanceId = get(values, 'instanceId') ? 'instanceId' : 'missing'
    if (!UUID.test(get(values, 'workspaceId'))) all.workspaceId = get(values, 'workspaceId') ? 'uuid' : 'missing'
    if (flow === 'public' && !get(values, 'allowedCidrs') && get(values, 'noWafOk') !== 'yes') all.noWafOk = 'noWaf'
  } else {
    const found = cfnProblems(cfnFields(values))
    all = {}
    for (const [key, problem] of Object.entries(found)) {
      const field = (Object.keys(CFN_KEY) as FieldId[]).find((name) => CFN_KEY[name] === key) ?? (key as FieldId)
      all[field] = problem
    }
    if (get(values, 'entry') === 'alb' && !get(values, 'apiSgId')) all.apiSgId = 'missing'
  }
  for (const field of item.fields) if (all[field]) out[field] = all[field]
  return out
}

/** Non-blocking notes on what was typed: an ARM instance type does not match the x86_64 image, so EC2 refuses to launch it and the stack rolls back. */
export function stepWarnings(item: StepDef, values: Values): Partial<Record<FieldId, 'arm'>> {
  return item.fields?.includes('instanceType') && isArmInstanceType(get(values, 'instanceType')) ? { instanceType: 'arm' } : {}
}

export type CommandBlock = { key: string; command: string; dir?: string }
export type LinkBlock = { key: string; url: string }
export type FileBlock = { name: string; content: string }
export type StepView = { commands: CommandBlock[]; links: LinkBlock[]; file?: FileBlock; folded?: CommandBlock[] }

const SSM_PLUGIN_URL = 'https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-install-plugin.html'
const regionOk = (values: Values) => /^[a-z]{2}(-[a-z]+)+-[0-9]$/.test(get(values, 'region')) // nosemgrep: detect-redos -- each group starts with '-' and holds no '-', so matching is linear; input is a short Region name
const awsArgs = (values: Values) => `--profile ${get(values, 'profile') || '<your-profile>'} --region ${get(values, 'region') || '<region>'}`

/** The parameter file of a flow, as the user saves it. */
export function flowFile(flow: FlowId, values: Values): FileBlock {
  if (isMulticaFlow(flow)) return { name: PARAM_FILE_NAME, content: JSON.stringify(parameterFile(multicaInput(flow, values)), null, 2) + '\n' }
  return { name: CFN_FILE, content: cfnJson(platformOf(flow), cfnFields(values)) }
}

/** The commands, links and file one step shows. Every command is one the old guides showed, a read-only AWS CLI call,
 *  or a version check; nothing here is a new script. */
export function stepView(flow: FlowId, id: StepId, values: Values): StepView {
  const view: StepView = { commands: [], links: [] }
  const add = (key: string, command: string, dir?: string) => view.commands.push(dir ? { key, command, dir } : { key, command })
  if (id === 'c1') {
    view.links.push({ key: 'awsCli', url: 'https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html' })
    if (flow === 'private') view.links.push({ key: 'ssmPlugin', url: SSM_PLUGIN_URL })
    add('versions', `aws --version && python3 --version && curl --version${flow === 'private' ? ' && session-manager-plugin --version' : ''}`)
    return view
  }
  if (id === 'c2') { add('ssoLogin', `aws sso login --profile ${get(values, 'profile') || '<your-profile>'}`); return view }
  if (isMulticaFlow(flow)) {
    const input = multicaInput(flow, values)
    const run = commands(input)
    const instance = INSTANCE_ID.test(get(values, 'instanceId')) ? get(values, 'instanceId') : null
    const withId = (command: string) => (instance ? command.replace('<instance-id>', instance) : command)
    switch (id) {
      case 'c3': add('whoami', run.whoami); break
      case 'mCert':
        if (regionOk(values)) view.links.push({ key: 'acm', url: `https://${input.region}.console.aws.amazon.com/acm/home?region=${input.region}#/certificates/list` })
        add('listCertificates', `aws acm list-certificates --certificate-statuses ISSUED ${awsArgs(values)}`)
        break
      case 'mSmtp': if (regionOk(values)) view.links.push({ key: 'secrets', url: `https://${input.region}.console.aws.amazon.com/secretsmanager/listsecrets?region=${input.region}` }); break
      case 'mFiles': add('getFiles', run.getFiles); break
      case 'mParams': view.file = flowFile(flow, values); break
      case 'mDeploy': add('deploy', run.deploy, WORK_DIR); if (regionOk(values)) view.links.push({ key: 'createStack', url: consoleUrl(input.region) }); break
      case 'mVerify': add('verify', run.verify, WORK_DIR); break
      case 'mInstanceId': add('instanceId', run.instanceId); break
      case 'mForward': add('forwardWeb', withId(run.forwardWeb)); add('forwardApi', withId(run.forwardApi)); break
      case 'mDnsPoint': add('dnsTarget', run.dnsTarget); break
      case 'mLogin':
        if (!input.smtpHost) {
          // reading the code needs aws ssm start-session, so the Session Manager plugin; the private flow installs it in c1
          if (flow === 'public') {
            view.links.push({ key: 'ssmPlugin', url: SSM_PLUGIN_URL })
            add('instanceId', run.instanceId)
          }
          add('loginCode', withId(run.loginCode)); add('loginCodeOnHost', run.loginCodeOnHost)
        }
        break
    }
    return view
  }
  const platform = platformOf(flow)
  const fields = cfnFields(values)
  const cmd = Object.fromEntries(cfnCommands(platform, fields).map((item) => [item.key, item.command]))
  const links = Object.fromEntries(cfnConsoleLinks(fields).map((item) => [item.key, item.url]))
  const link = (key: string) => { if (links[key]) view.links.push({ key, url: links[key] }) }
  switch (id) {
    case 'c3': add('whoami', cmd.whoami); break
    case 'rModel': link('models'); break
    case 'rNetwork':
      link('subnets')
      add('describeSubnets', `aws ec2 describe-subnets --filters Name=vpc-id,Values=${fields.vpcId || '<vpc-id>'} --query "Subnets[].[SubnetId,CidrBlock,AvailabilityZone]" --output table ${awsArgs(values)}`)
      break
    case 'rFiles': add('getFiles', cmd.getFiles); view.file = flowFile(flow, values); break
    case 'rCheck': add('check', cmd.check, CFN_WORK_DIR); break
    case 'rA': add('a', cmd.a, CFN_WORK_DIR); view.folded = [{ key: 'deploy', command: cmd.deploy, dir: CFN_WORK_DIR }]; link('stacks'); break
    case 'rB3': add('b3', cmd.b3, CFN_WORK_DIR); link('secrets'); if (fields.patSecretArn) view.file = flowFile(flow, values); break
    case 'rB': add('b', cmd.b, CFN_WORK_DIR); break
    case 'rC': add('c', cmd.c, CFN_WORK_DIR); link('stacks'); break
    case 'rNet': add('net', cmd.net, CFN_WORK_DIR); break
    case 'rVerify': add('verify', cmd.verify, CFN_WORK_DIR); break
  }
  return view
}

/** "Clean up (any time)", from the side panel or the finish screen. */
export function cleanupCommand(flow: FlowId, values: Values): CommandBlock {
  if (isMulticaFlow(flow)) return { key: 'cleanup', command: commands(multicaInput(flow, values)).cleanup, dir: WORK_DIR }
  return { key: 'cleanup', command: cfnCommands(platformOf(flow), cfnFields(values)).find((item) => item.key === 'cleanup')!.command, dir: CFN_WORK_DIR }
}

/** What the finish screen hands back: the connect form's three values, or the runtime's device name. */
export function finishValues(flow: FlowId, values: Values): { multicaUrl: string; webUrl: string; workspaceId: string } | { device: string } {
  if (isMulticaFlow(flow)) return { ...connectValues(multicaInput(flow, values)), workspaceId: get(values, 'workspaceId') }
  return { device: cfnDeviceName(platformOf(flow), cfnFields(values)) }
}

// ---- progress kept on this computer --------------------------------------------------------------------------------

export const STORE_PREFIX = 'agent-space-multica.wizard.'
export const storeKey = (flow: FlowId | 'common') => `${STORE_PREFIX}${flow}`
/** The only fields kept between visits. Not kept: the SMTP user name (for Amazon SES it is an access key id). Nothing
 *  secret exists to keep: see FieldId. */
export const PERSISTED: ReadonlySet<FieldId> = new Set<FieldId>([
  'profile', 'region', 'account', 'deploymentName', 'adminEmail', 'instanceType', 'domainName', 'certificateArn', 'allowedCidrs', 'noWafOk',
  'smtpHost', 'smtpPort', 'smtpFromEmail', 'smtpPasswordSecretArn', 'instanceId', 'workspaceId', 'multicaServerUrl', 'sharedWith', 'purpose',
  'ownerTag', 'modelId', 'foundationModelId', 'vpcId', 'subnetId', 'vpcDnsCidr', 'entry', 'apiSgId', 'apiPort', 'patSecretArn',
])
const MAX_VALUE = 512

export type Progress = { at: StepId; done: StepId[]; values: Values }
export type CommonProgress = { done: Partial<Record<CommonStep, FlowId>>; values: Pick<Values, 'profile' | 'region' | 'account'> }

function keep(values: unknown, only: ReadonlySet<FieldId>): Values {
  const out: Values = {}
  if (!values || typeof values !== 'object') return out
  for (const [key, value] of Object.entries(values as Record<string, unknown>)) {
    if (only.has(key as FieldId) && typeof value === 'string' && value.length <= MAX_VALUE) out[key as FieldId] = value
  }
  return out
}

/** The JSON kept for a flow: the step, the steps marked done and the allowed fields only. */
export function saveProgress(flow: FlowId, progress: Progress): string {
  const ids = new Set(FLOW_STEPS[flow].map((item) => item.id))
  return JSON.stringify({ at: ids.has(progress.at) ? progress.at : FLOW_STEPS[flow][0].id, done: progress.done.filter((id) => ids.has(id)), values: keep(progress.values, PERSISTED) }) // nosemgrep: no-stringify-keys -- serialises progress for storage; never compared or hashed
}

export function loadProgress(flow: FlowId, text: string | null): Progress | null {
  if (!text) return null
  try {
    const raw = JSON.parse(text) as { at?: unknown; done?: unknown; values?: unknown }
    const ids = new Set<string>(FLOW_STEPS[flow].map((item) => item.id))
    if (typeof raw.at !== 'string' || !ids.has(raw.at)) return null
    const done = Array.isArray(raw.done) ? raw.done.filter((id): id is StepId => typeof id === 'string' && ids.has(id)) : []
    return { at: raw.at as StepId, done, values: keep(raw.values, PERSISTED) }
  } catch { return null }
}

const COMMON_FIELDS: ReadonlySet<FieldId> = new Set<FieldId>(['profile', 'region', 'account'])

export function saveCommon(common: CommonProgress): string {
  const done: Partial<Record<CommonStep, FlowId>> = {}
  for (const id of COMMON_STEPS) if (common.done[id] && FLOWS.includes(common.done[id]!)) done[id] = common.done[id]
  return JSON.stringify({ done, values: keep(common.values, COMMON_FIELDS) })
}

export function loadCommon(text: string | null): CommonProgress {
  const empty: CommonProgress = { done: {}, values: {} }
  if (!text) return empty
  try {
    const raw = JSON.parse(text) as { done?: Record<string, unknown>; values?: unknown }
    const done: Partial<Record<CommonStep, FlowId>> = {}
    for (const id of COMMON_STEPS) { const by = raw.done?.[id]; if (typeof by === 'string' && FLOWS.includes(by as FlowId)) done[id] = by as FlowId }
    return { done, values: keep(raw.values, COMMON_FIELDS) }
  } catch { return empty }
}

/** The next step from `index`: a common step already done (in any flow) whose values pass here is skipped. */
export function nextIndex(flow: FlowId, index: number, values: Values, common: CommonProgress): number {
  const steps = FLOW_STEPS[flow]
  let next = index + 1
  while (next < steps.length - 1 && steps[next].common && common.done[steps[next].id as CommonStep] && Object.keys(stepProblems(flow, steps[next], values)).length === 0) next += 1
  return Math.min(next, steps.length)
}
