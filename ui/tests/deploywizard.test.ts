// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
// The deploy wizard (full-page dialog, four flows): it must write exactly what the one-page guides it replaces wrote,
// keep only harmless values on this computer, and block "Next" only on a form step whose values the templates refuse.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { CFN_DEFAULTS, cfnCommands, cfnJson, DEFAULT_INSTANCE_TYPE, type CfnFields } from '../src/cfnGuide.ts'
import { CATALOGS } from '../src/copy.ts'
import { commands, connectValues, DEFAULT_INPUT, parameterFile, type FromZeroInput } from '../src/fromZeroPlan.ts'
import { INSTANCE_TYPE_PATTERN, instanceTypeProblem, isArmInstanceType } from '../src/instanceType.ts'
import {
  cfnFields, cleanupCommand, COMMON_STEPS, defaultValues, finishValues, flowFile, FLOW_STEPS, FLOWS, inertSiblings, LIVE_REGION_CLASS, loadCommon, loadProgress, multicaInput, nextIndex,
  PERSISTED, saveCommon, saveProgress, stagesOf, stepProblems, stepView, stepWarnings, type FieldId, type FlowId, type StepId, type Values,
} from '../src/wizardPlan.ts'

const MULTICA: Values = {
  ...defaultValues('public'), profile: 'my-test', region: 'us-west-2', deploymentName: 'multica-demo', adminEmail: 'you@example.com',
  domainName: 'multica.example.com', certificateArn: 'arn:aws:acm:us-west-2:123456789012:certificate/00000000-0000-0000-0000-000000000000',
  allowedCidrs: '203.0.113.0/24, 198.51.100.7/32', instanceId: 'i-0123456789ab', workspaceId: '00000000-0000-4000-8000-000000000000',
}
const RUNTIME: Values = {
  ...defaultValues('ec2'), profile: 'test', region: 'us-east-1', account: '123456789012', ownerTag: 'platform-team', deploymentName: 'demo',
  multicaServerUrl: 'https://multica.example.com', workspaceId: '00000000-0000-4000-8000-000000000000', modelId: 'us.anthropic.claude-sonnet-4-6',
  foundationModelId: 'anthropic.claude-sonnet-4-6', vpcId: 'vpc-0123456789abcdef0', subnetId: 'subnet-0123456789abcdef0', vpcDnsCidr: '10.0.0.2/32',
}
const stepOf = (flow: FlowId, id: StepId) => FLOW_STEPS[flow].find((item) => item.id === id)!
const commandOf = (flow: FlowId, id: StepId, values: Values, index = 0) => stepView(flow, id, values).commands[index].command

test('the four flows have the planned steps, every step and stage has words in both languages, and C1-C3 are shared', () => {
  assert.deepEqual(FLOWS.map((flow) => FLOW_STEPS[flow].length), [14, 18, 19, 20])
  for (const flow of FLOWS) {
    const ids = FLOW_STEPS[flow].map((item) => item.id)
    assert.deepEqual(ids.slice(0, 4), ['what', 'c1', 'c2', 'c3'], flow)
    assert.equal(new Set(ids).size, ids.length, flow)
    for (const lang of ['en', 'zh-CN'] as const) {
      const d = CATALOGS[lang].dw
      assert.ok(d.flows[flow].title && d.creates[flow].length === 3, `${lang} ${flow}`)
      for (const item of FLOW_STEPS[flow]) {
        assert.ok(d.steps[item.id]?.title && d.steps[item.id].what && d.steps[item.id].check, `${lang} ${flow} ${item.id}`)
        assert.ok(d.where[item.where], `${lang} ${item.where}`)
        for (const view of [stepView(flow, item.id, MULTICA), stepView(flow, item.id, RUNTIME)]) {
          for (const cmd of [...view.commands, ...(view.folded ?? [])]) assert.ok(d.cmd[cmd.key], `${lang} cmd ${cmd.key}`)
          for (const link of view.links) assert.ok(d.links[link.key], `${lang} link ${link.key}`)
        }
        for (const field of item.fields ?? []) assert.ok(d.fields[field]?.label, `${lang} field ${field}`)
      }
      for (const stage of stagesOf(flow)) assert.ok(d.stages[stage], `${lang} stage ${stage}`)
    }
  }
  assert.deepEqual(stagesOf('private'), ['prepare', 'fill', 'deploy', 'verify', 'connect'])
  assert.deepEqual(stagesOf('public'), ['prepare', 'fill', 'deploy', 'live', 'verify', 'connect'])
  // every stage holds a step: the network step is the runtime's "Open it" (no empty segment on the bar)
  assert.deepEqual(stagesOf('ec2'), ['prepare', 'fill', 'deploy', 'live', 'verify'])
  assert.deepEqual(stagesOf('agentcore'), ['prepare', 'fill', 'deploy', 'live', 'verify'])
  for (const flow of FLOWS) for (const stage of stagesOf(flow)) assert.ok(FLOW_STEPS[flow].some((item) => item.stage === stage), `${flow} ${stage}`)
  // a form step holds at most three inputs, except the optional SMTP step (all five belong together)
  for (const flow of FLOWS) for (const item of FLOW_STEPS[flow]) if (item.id !== 'mSmtp') assert.ok((item.fields ?? []).filter((f) => f !== 'noWafOk' && f !== 'entry').length <= 3, `${flow} ${item.id}`)
})

test('Multica flows: the parameter file and every command are the old guide\'s, for the same answers', () => {
  for (const flow of ['private', 'public'] as const) {
    const input: FromZeroInput = { ...DEFAULT_INPUT, deploymentName: 'multica-demo', adminEmail: 'you@example.com', profile: 'my-test', exposure: flow,
      ...(flow === 'public' ? { domainName: MULTICA.domainName!, certificateArn: MULTICA.certificateArn!, allowedCidrs: MULTICA.allowedCidrs! } : {}) }
    assert.deepEqual(multicaInput(flow, MULTICA), input, flow)
    assert.equal(flowFile(flow, MULTICA).content, JSON.stringify(parameterFile(input), null, 2) + '\n')
    assert.equal(flowFile(flow, MULTICA).name, 'multica-params.json')
    const run = commands(input)
    const withId = (cmd: string) => cmd.replace('<instance-id>', MULTICA.instanceId!)
    assert.equal(commandOf(flow, 'c3', MULTICA), run.whoami)
    assert.equal(commandOf(flow, 'mFiles', MULTICA), run.getFiles)
    assert.equal(commandOf(flow, 'mDeploy', MULTICA), run.deploy)
    assert.equal(commandOf(flow, 'mVerify', MULTICA), run.verify)
    assert.equal(cleanupCommand(flow, MULTICA).command, run.cleanup)
    assert.deepEqual(finishValues(flow, MULTICA), { ...connectValues(input), workspaceId: MULTICA.workspaceId })
    if (flow === 'private') {
      assert.equal(commandOf(flow, 'mInstanceId', MULTICA), run.instanceId)
      assert.deepEqual(stepView(flow, 'mForward', MULTICA).commands.map((cmd) => cmd.command), [withId(run.forwardWeb), withId(run.forwardApi)])
      assert.deepEqual(stepView(flow, 'mLogin', MULTICA).commands.map((cmd) => cmd.command), [withId(run.loginCode), run.loginCodeOnHost])
      // before the instance id is pasted, the placeholder stays
      assert.equal(commandOf(flow, 'mForward', { ...MULTICA, instanceId: '' }), run.forwardWeb)
    } else {
      assert.equal(commandOf(flow, 'mDnsPoint', MULTICA), run.dnsTarget)
      assert.deepEqual(stepView(flow, 'mLogin', MULTICA).commands.map((cmd) => cmd.command), [run.instanceId, withId(run.loginCode), run.loginCodeOnHost])
      // with SMTP the code arrives by email: no log commands
      assert.deepEqual(stepView(flow, 'mLogin', { ...MULTICA, smtpHost: 'email-smtp.us-west-2.amazonaws.com' }).commands, [])
      // reading the code from the log needs the Session Manager plugin, which the public c1 does not install
      assert.deepEqual(stepView(flow, 'mLogin', MULTICA).links.map((link) => link.key), ['ssmPlugin'])
      assert.deepEqual(stepView(flow, 'mLogin', { ...MULTICA, smtpHost: 'email-smtp.us-west-2.amazonaws.com' }).links, [])
      assert.ok(!stepView(flow, 'c1', MULTICA).links.some((link) => link.key === 'ssmPlugin'))
    }
  }
  // the plugin hint on verify only in the private flow (only private_checks needs it), the https:// one only in public
  for (const lang of ['en', 'zh-CN'] as const) {
    const byFlow = CATALOGS[lang].dw.steps.mVerify.errorsByFlow
    assert.match((byFlow.private ?? []).join(' '), /Session Manager plugin/, lang)
    assert.doesNotMatch((byFlow.public ?? []).join(' ') + CATALOGS[lang].dw.steps.mVerify.errors.join(' '), /Session Manager plugin/, lang)
  }
  // the private file never carries what was typed for public mode
  assert.deepEqual(JSON.parse(flowFile('private', MULTICA).content).map((p: { ParameterKey: string }) => p.ParameterKey), ['DeploymentName', 'AdminEmail', 'ExposureMode', 'InstanceType'])
})

test('runtime flows: the parameter file and every command are the old guide\'s, for the same answers', () => {
  for (const flow of ['ec2', 'agentcore'] as const) {
    const values = { ...RUNTIME, instanceType: DEFAULT_INSTANCE_TYPE[flow] }
    const old: CfnFields = { ...CFN_DEFAULTS, awsProfile: 'test', region: 'us-east-1', expectedAccount: '123456789012', ownerTag: 'platform-team', deploymentName: 'demo',
      multicaServerUrl: values.multicaServerUrl!, workspaceId: values.workspaceId!, modelId: values.modelId!, foundationModelId: values.foundationModelId!,
      vpcId: values.vpcId!, subnetId: values.subnetId!, vpcDnsCidr: values.vpcDnsCidr!, instanceType: DEFAULT_INSTANCE_TYPE[flow] }
    assert.deepEqual(cfnFields(values), old, flow)
    assert.equal(flowFile(flow, values).content, cfnJson(flow, old))
    assert.equal(flowFile(flow, values).name, 'my-deploy.json')
    const run = Object.fromEntries(cfnCommands(flow, old).map((item) => [item.key, item.command]))
    const steps: Array<[StepId, string]> = [['c3', 'whoami'], ['rFiles', 'getFiles'], ['rCheck', 'check'], ['rA', 'a'], ['rB3', 'b3'], ['rC', 'c'], ['rNet', 'net'], ['rVerify', 'verify']]
    if (flow === 'agentcore') steps.push(['rB', 'b'])
    for (const [id, key] of steps) assert.equal(commandOf(flow, id, values), run[key], `${flow} ${id}`)
    assert.equal(stepView(flow, 'rA', values).folded?.[0].command, run.deploy) // "deploy in one go" is a fold, not a step
    assert.equal(cleanupCommand(flow, values).command, run.cleanup)
    assert.deepEqual(finishValues(flow, values), { device: `${flow === 'ec2' ? 'ec2' : 'agentcore'}-demo-rt-main` })
  }
  assert.ok(!FLOW_STEPS.ec2.some((item) => item.id === 'rB'))
  // an internal load balancer carries its security group and port; public HTTPS never does, whatever was typed before
  const alb = { ...RUNTIME, entry: 'alb', apiSgId: 'sg-0123456789abcdef0', apiPort: '8080' }
  assert.deepEqual([cfnFields(alb).apiSgId, cfnFields(alb).apiPort], ['sg-0123456789abcdef0', '8080'])
  assert.deepEqual([cfnFields({ ...alb, entry: 'https' }).apiSgId, cfnFields({ ...alb, entry: 'https' }).apiPort], ['', '80'])
  // the secret ARN b3 prints, once pasted, goes into the file and the step offers the file again
  const arn = 'arn:aws:secretsmanager:us-east-1:123456789012:secret:asx/pat-AbCdEf'
  assert.equal(JSON.parse(flowFile('ec2', { ...RUNTIME, patSecretArn: arn }).content).PAT_SECRET_ARN, arn)
  assert.ok(stepView('ec2', 'rB3', { ...RUNTIME, patSecretArn: arn }).file)
  assert.equal(stepView('ec2', 'rB3', RUNTIME).file, undefined)
})

test('every command is one of the scripts, a read-only AWS CLI call, a copy out of the app folder or a version check', () => {
  const allowed = [
    /^bash multica-cp\.sh multica-params\.json (deploy|verify|cleanup) --profile \S+ --region \S+$/,
    /^bash agentcore-bridge\/deployment\/provision\.sh my-deploy\.json (check|deploy|a|b3|b|c|net|verify|cleanup)$/,
    /^aws (sts get-caller-identity|cloudformation describe-stacks|acm list-certificates|ec2 describe-subnets|ssm start-session|sso login) /,
    /^(mkdir -p ~\/agent-space-deploy && )?cp -R "\$\{KIROCREW_HOME:-\$HOME\/\.kiro\/crew\}\/apps\/agent-space-multica\/deploy\//,
    /^sudo bash -c 'cd \/srv\/multica\/config && docker compose logs backend \| grep "Verification code for"'$/,
    /^aws --version && python3 --version && curl --version( && session-manager-plugin --version)?$/,
  ]
  for (const flow of FLOWS) for (const values of [MULTICA, RUNTIME, defaultValues(flow)]) {
    const cmds = FLOW_STEPS[flow].flatMap((item) => { const view = stepView(flow, item.id, values); return [...view.commands, ...(view.folded ?? [])] })
    cmds.push(cleanupCommand(flow, values))
    for (const { command } of cmds) assert.ok(allowed.some((rule) => rule.test(command)), `${flow}: ${command}`)
  }
  for (const flow of FLOWS) for (const item of FLOW_STEPS[flow]) for (const link of stepView(flow, item.id, { ...MULTICA, ...RUNTIME }).links) assert.match(link.url, /^https:\/\/([a-z0-9-]+\.console\.aws\.amazon\.com|docs\.aws\.amazon\.com)\//)
})

test('progress on this computer: only the listed fields, never a token, PAT, code, password or key', () => {
  // structurally: no field of any flow is one of those
  const fields = new Set(FLOWS.flatMap((flow) => FLOW_STEPS[flow].flatMap((item) => item.fields ?? [])))
  for (const field of fields) assert.doesNotMatch(field, /token|^pat$|code|password(?!SecretArn)|key|jwt/i, field)
  assert.ok(!PERSISTED.has('smtpUsername')) // an SES SMTP user name is an access key id
  for (const field of PERSISTED) assert.ok(fields.has(field), `${field} is a real field`)
  const leaky = { ...MULTICA, ...RUNTIME, smtpUsername: 'AKIAEXAMPLE', pat: 'mul_secret', token: 'eyJ', code: '123456', password: 'p', awsSecretAccessKey: 'x', long: 'y' } as unknown as Values
  for (const flow of FLOWS) {
    const text = saveProgress(flow, { at: 'c2', done: ['c1', 'nope' as StepId], values: { ...leaky, deploymentName: 'x'.repeat(513) } })
    const raw = JSON.parse(text)
    assert.deepEqual(Object.keys(raw).sort(), ['at', 'done', 'values'])
    assert.deepEqual(raw.done, ['c1'])
    for (const key of Object.keys(raw.values)) assert.ok(PERSISTED.has(key as FieldId), key)
    assert.doesNotMatch(text, /AKIAEXAMPLE|mul_secret|eyJ|123456"|awsSecret/)
    assert.equal(raw.values.deploymentName, undefined) // over 512 characters: dropped
    const back = loadProgress(flow, text)!
    assert.equal(back.at, 'c2')
    assert.equal(back.values.profile, leaky.profile)
    assert.equal(loadProgress(flow, JSON.stringify({ ...raw, at: 'gone' })), null)
    assert.equal(loadProgress(flow, '{not json'), null)
    assert.equal(loadProgress(flow, null), null)
  }
  // the shared first steps keep only who did them and the profile, Region and account
  const common = loadCommon(saveCommon({ done: { c1: 'private', c2: 'nowhere' as FlowId }, values: { ...leaky } }))
  assert.deepEqual(common, { done: { c1: 'private' }, values: { profile: 'test', region: 'us-east-1', account: '123456789012' } })
  assert.deepEqual(loadCommon('[]'), { done: {}, values: {} })
  assert.deepEqual([...COMMON_STEPS], ['c1', 'c2', 'c3'])
  // the page itself reads and writes only these keys
  const page = readFileSync(new URL('../src/DeployWizard.tsx', import.meta.url), 'utf8')
  assert.deepEqual([...page.matchAll(/localStorage\.(\w+)/g)].map((m) => m[1]).sort(), ['getItem', 'removeItem', 'setItem'])
  assert.doesNotMatch(page, /type="password"/)
})

test('"Next" waits only on a form step whose values the templates would refuse', () => {
  const blocked = (flow: FlowId, id: StepId, values: Values) => Object.keys(stepProblems(flow, stepOf(flow, id), values)).length > 0
  // command and info steps never block, whatever was typed
  for (const flow of FLOWS) for (const item of FLOW_STEPS[flow]) if (!item.fields) assert.equal(blocked(flow, item.id, {}), false, `${flow} ${item.id}`)
  // a form step: missing or refused values block, valid ones don't
  assert.deepEqual(stepProblems('private', stepOf('private', 'mName'), { ...MULTICA, adminEmail: '' }), { adminEmail: 'email' })
  assert.deepEqual(stepProblems('private', stepOf('private', 'mName'), { ...MULTICA, adminEmail: 'You@Example.com' }), { adminEmail: 'lowercase' })
  assert.equal(blocked('private', 'mName', MULTICA), false)
  assert.equal(blocked('private', 'c3', { ...MULTICA, account: '' }), false) // optional in a Multica flow
  assert.equal(blocked('ec2', 'c3', { ...RUNTIME, account: '' }), true) // the script needs EXPECTED_ACCOUNT
  assert.equal(blocked('private', 'mInstanceId', { ...MULTICA, instanceId: 'i-xyz' }), true)
  assert.equal(blocked('public', 'mCert', { ...MULTICA, region: 'eu-west-1' }), true) // the certificate is in another Region
  // no allowlist: only with the box ticked
  assert.equal(blocked('public', 'mCidrs', { ...MULTICA, allowedCidrs: '' }), true)
  assert.equal(blocked('public', 'mCidrs', { ...MULTICA, allowedCidrs: '', noWafOk: 'yes' }), false)
  // SMTP is optional: empty passes, half-filled does not
  assert.equal(blocked('public', 'mSmtp', MULTICA), false)
  assert.equal(blocked('public', 'mSmtp', { ...MULTICA, smtpHost: 'smtp.example.com' }), true)
  // a runtime can never reach a loopback Multica
  assert.deepEqual(stepProblems('ec2', stepOf('ec2', 'rMultica'), { ...RUNTIME, multicaServerUrl: 'http://127.0.0.1:8080' }), { multicaServerUrl: 'loopback' })
  assert.equal(blocked('ec2', 'rEntry', { ...RUNTIME, entry: 'alb', apiSgId: '' }), true)
  assert.equal(blocked('ec2', 'rEntry', { ...RUNTIME, entry: 'https', apiSgId: '' }), false)
  assert.equal(blocked('ec2', 'rB3', RUNTIME), false) // the secret ARN is optional
  assert.equal(blocked('ec2', 'rB3', { ...RUNTIME, patSecretArn: 'mul_not-an-arn' }), true)
  // the shared first steps: skipped once done (in any flow) and still valid here; shown again when not
  const common = { done: { c1: 'private', c2: 'private', c3: 'private' } as const, values: {} }
  assert.equal(FLOW_STEPS.ec2[nextIndex('ec2', 0, RUNTIME, common)].id, 'rOwner')
  assert.equal(FLOW_STEPS.ec2[nextIndex('ec2', 0, { ...RUNTIME, account: '' }, common)].id, 'c3') // done in a Multica flow without the account
  assert.equal(FLOW_STEPS.ec2[nextIndex('ec2', 0, RUNTIME, { done: {}, values: {} })].id, 'c1')
  assert.equal(nextIndex('private', FLOW_STEPS.private.length - 1, MULTICA, common), FLOW_STEPS.private.length) // past the last: the finish screen
})

test('the instance type is typed in: the templates\' shape, x86_64 hints, a warning (not a block) for ARM', () => {
  // the same values the deploy/ tests check against the templates' pattern (#35), plus a few
  for (const type of ['t3.medium', 'm6i.large', 'c7i.xlarge', 't3a.2xlarge', 'c7i-flex.large', 'm5zn.12xlarge', 'c6in.xlarge', 'u-6tb1.metal', 'r7iz.metal-16xl', 'm7i.metal-24xl', 'g5.xlarge', 't4g.small']) assert.equal(instanceTypeProblem(type), null, type)
  for (const type of ['medium', 'T3.medium', 't3', 't3.', '.medium', 't3medium', 't3..medium', 't3.-large', 't3.medium;id', 't3.$(id)', 't3_medium', '-t3.medium', 't3.medium,x', "t3.'medium'", 't3.medium\nid', 't3 medium', 'https://t3.medium']) assert.equal(instanceTypeProblem(type), 'instanceType', JSON.stringify(type))
  assert.equal(instanceTypeProblem('  '), 'missing')
  for (const type of ['t4g.small', 'm7g.large', 'm7gd.xlarge', 'c7gn.large', 'g5g.xlarge', 'a1.large', 'r8g.medium', 'im4gn.large']) assert.ok(isArmInstanceType(type), type)
  for (const type of ['t3.medium', 'm6i.large', 'g5.xlarge', 'g4dn.xlarge', 'inf2.xlarge', 'c7i.large']) assert.ok(!isArmInstanceType(type), type)
  assert.deepEqual(stepWarnings(stepOf('private', 'mSize'), { instanceType: 't4g.medium' }), { instanceType: 'arm' })
  assert.equal(Object.keys(stepProblems('private', stepOf('private', 'mSize'), { ...MULTICA, instanceType: 't4g.medium' })).length, 0) // warns, never blocks
  assert.deepEqual(stepProblems('ec2', stepOf('ec2', 'rSize'), { ...RUNTIME, instanceType: 'big' }), { instanceType: 'invalid' })
  // the three templates (#35): the same AllowedPattern string, no allowlist, and the wizard's defaults are their Default
  const templates: Array<[string, string]> = [['multica-control-plane/template.yaml', DEFAULT_INPUT.instanceType], ['ec2-runner/stack-runner.yaml', DEFAULT_INSTANCE_TYPE.ec2], ['agentcore-bridge/deployment/stack-c-bridge.yaml', DEFAULT_INSTANCE_TYPE.agentcore]]
  for (const [path, fallback] of templates) {
    const text = readFileSync(new URL(`../../deploy/${path}`, import.meta.url), 'utf8')
    const block = text.split('\n  InstanceType:\n')[1].split(/\n  [A-Za-z]+:\n/)[0]
    assert.equal(block.match(/Default: (\S+)/)?.[1], fallback, path)
    assert.equal(block.match(/AllowedPattern: '(.*)'/)?.[1]?.replace(/''/g, "'"), INSTANCE_TYPE_PATTERN.source, path)
    assert.doesNotMatch(block, /AllowedValues/, path)
  }
  for (const lang of ['en', 'zh-CN'] as const) {
    const f = CATALOGS[lang].dw.fields
    for (const key of ['instanceType', 'rInstanceType', 'bridgeInstanceType']) assert.match(f[key].help, /x86_64/, `${lang} ${key}`)
    assert.match(f.instanceType.help, /t3\.medium/); assert.match(f.bridgeInstanceType.help, /t3\.small/)
    // #36: Dedicated Host types pass the format check, but deploying them fails
    const rSize = CATALOGS[lang].dw.steps.rSize
    for (const text of [f.instanceType.help, f.rInstanceType.help, f.bridgeInstanceType.help, CATALOGS[lang].dw.steps.mSize.errors.join(' '),
      ...(['ec2', 'agentcore'] as const).map((flow) => (rSize.errorsByFlow?.[flow] ?? []).join(' '))]) assert.match(text, /mac\*\.metal/, lang)
    // the size hint names the machine step exactly as that flow titles it
    for (const flow of ['ec2', 'agentcore'] as const) {
      const titles = CATALOGS[lang].dw.titles
      assert.ok((rSize.errorsByFlow?.[flow] ?? []).join(' ').includes(titles.rC(titles.machine[flow])), `${lang} ${flow}`)
    }
    assert.match(CATALOGS[lang].dw.armWarning, /ARM|Graviton/)
    // PR #35 review H-1: an ARM type never boots on these x86_64 images; EC2 refuses it and the stack rolls back
    assert.match(CATALOGS[lang].dw.armWarning, lang === 'en' ? /refuses to launch it and the stack rolls back/ : /EC2 会拒绝启动它，stack 随之回滚/)
    assert.doesNotMatch(CATALOGS[lang].dw.armWarning, /would start|能开起来|会开机/)
  }
})

test('the open wizard makes the rest of the app inert, but not itself or the toast region (PR #39 recheck L-1)', () => {
  const node = (name: string) => ({ name, classList: { contains: (c: string) => c === name } })
  const wizard = node('ms-dw'), topbar = node('ms-topbar'), syncbar = node('ms-syncbar'), body = node('ms-body'), toasts = node(LIVE_REGION_CLASS)
  assert.deepEqual(inertSiblings([topbar, syncbar, body, toasts, wizard], wizard).map((el) => el.name), ['ms-topbar', 'ms-syncbar', 'ms-body'])
  // the class is the one App renders on its aria-live toast region
  assert.match(readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8'), new RegExp(`className="${LIVE_REGION_CLASS}" aria-live="polite"`))
})
