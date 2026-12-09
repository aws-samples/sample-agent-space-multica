// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
// "No Multica yet?" (0.4.6): the guide's parameter file must be one the CloudFormation template accepts, in both modes.
// Read the template's own Parameters, AllowedPattern and Rules rather than repeating them here.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { CATALOGS } from '../src/copy.ts'
import { DEFAULT_INPUT, PATTERNS, PRIVATE_WEB, SMTP_PORTS, TEMPLATE_DIR, TEMPLATE_PARAMS, commands, connectValues, consoleUrl, parameterFile, problems, type FromZeroInput } from '../src/fromZeroPlan.ts'

const TEMPLATE = readFileSync(new URL('../../deploy/multica-control-plane/template.yaml', import.meta.url), 'utf8')

/** Parameters: name -> {AllowedPattern, AllowedValues, Default} from the template's YAML (two-space keys under Parameters). */
function templateParams(): Map<string, { pattern?: string; values?: string[]; hasDefault: boolean }> {
  const block = TEMPLATE.split(/\nParameters:\n/)[1].split(/\n(?=[A-Z][A-Za-z]+:)/)[0]
  const out = new Map<string, { pattern?: string; values?: string[]; hasDefault: boolean }>()
  for (const chunk of block.split(/\n(?=  [A-Za-z]+:\n)/)) {
    const name = chunk.match(/^\s*([A-Za-z]+):/)?.[1]
    if (!name) continue
    const pattern = chunk.match(/AllowedPattern: '(.*)'/)?.[1]?.replace(/''/g, "'")
    const values = chunk.match(/AllowedValues: \[(.*)\]/)?.[1].split(',').map((v) => v.trim())
    out.set(name, { pattern, values, hasDefault: /\n    Default:/.test(chunk) })
  }
  return out
}

const filled = (over: Partial<FromZeroInput>): FromZeroInput => ({ ...DEFAULT_INPUT, deploymentName: 'multica-demo', adminEmail: 'you@example.com', profile: 'my-test', ...over })
const PRIVATE = filled({})
const PUBLIC = filled({ exposure: 'public', domainName: 'multica.example.com', certificateArn: 'arn:aws:acm:us-west-2:123456789012:certificate/00000000-0000-0000-0000-000000000000', allowedCidrs: '203.0.113.0/24, 198.51.100.7/32' })

/** The template's Rules, evaluated on a parameter file (what CloudFormation checks before it creates anything). */
function ruleViolations(file: Array<{ ParameterKey: string; ParameterValue: string }>): string[] {
  const value = (key: string) => file.find((p) => p.ParameterKey === key)?.ParameterValue ?? ''
  const out: string[] = []
  if (value('ExposureMode') === 'public' && (!value('DomainName') || !value('CertificateArn'))) out.push('PublicNeedsDomainAndCertificate')
  if (value('ExposureMode') !== 'public' && (value('DomainName') || value('CertificateArn') || value('AllowedCidrs'))) out.push('PrivateTakesNoPublicSettings')
  if (value('SmtpHost') && !value('SmtpFromEmail')) out.push('SmtpComplete')
  return out
}

test('the three rules this test evaluates are the template\'s own', () => {
  for (const rule of ['PublicNeedsDomainAndCertificate', 'PrivateTakesNoPublicSettings', 'SmtpComplete']) assert.match(TEMPLATE, new RegExp(`\\n  ${rule}:\\n`))
  assert.equal((TEMPLATE.split('\nRules:\n')[1].split('\nConditions:')[0].match(/^  [A-Za-z]+:$/gm) ?? []).length, 3)
})

test('every guide parameter is a template parameter, with the same AllowedPattern and AllowedValues', () => {
  const params = templateParams()
  for (const [key] of TEMPLATE_PARAMS) assert.ok(params.has(key), `${key} is not in template.yaml`)
  for (const [key, regex] of Object.entries(PATTERNS)) assert.equal(regex.source.replace(/\\\//g, '/'), params.get(key)?.pattern, `${key} AllowedPattern differs from the template`)
  // InstanceType is typed in (the deploy wizard); its pattern is checked against all three templates in deploywizard.test.ts
  assert.ok(params.has('InstanceType'))
  assert.deepEqual([...SMTP_PORTS], params.get('SmtpPort')?.values)
  assert.deepEqual(params.get('ExposureMode')?.values, ['private', 'public'])
  // what the guide does not ask for has a default in the template
  const asked = new Set(TEMPLATE_PARAMS.map(([key]) => key))
  for (const [name, info] of params) if (!asked.has(name)) assert.ok(info.hasDefault, `${name} is not asked and has no Default`)
})

test('private and public parameter files pass every pattern and rule', () => {
  const params = templateParams()
  for (const input of [PRIVATE, PUBLIC, filled({ smtpHost: 'email-smtp.us-west-2.amazonaws.com', smtpFromEmail: 'noreply@example.com', smtpUsername: 'AKIAEXAMPLE', smtpPasswordSecretArn: 'arn:aws:secretsmanager:us-west-2:123456789012:secret:smtp-AbCdEf' })]) {
    assert.deepEqual(problems(input), {}, input.exposure)
    const file = parameterFile(input)
    assert.deepEqual(ruleViolations(file), [], input.exposure)
    for (const { ParameterKey, ParameterValue } of file) {
      const info = params.get(ParameterKey)!
      if (info.pattern && ParameterKey !== 'AllowedCidrs') assert.match(ParameterValue, new RegExp(info.pattern), ParameterKey)
      if (info.values) assert.ok(info.values.includes(ParameterValue), `${ParameterKey}=${ParameterValue}`)
    }
  }
  assert.equal(parameterFile(PUBLIC).find((p) => p.ParameterKey === 'AllowedCidrs')?.ParameterValue, '203.0.113.0/24,198.51.100.7/32')
  assert.deepEqual(parameterFile(PRIVATE).map((p) => p.ParameterKey), ['DeploymentName', 'AdminEmail', 'ExposureMode', 'InstanceType'])
})

test('the guide refuses what the template would refuse', () => {
  assert.equal(problems(filled({ adminEmail: 'You@Example.com' })).adminEmail, 'lowercase')
  assert.equal(problems(filled({ deploymentName: 'Bad_Name' })).deploymentName, 'name')
  assert.equal(problems(filled({ exposure: 'public' })).domainName, 'domain')
  assert.equal(problems(filled({ exposure: 'public' })).certificateArn, 'certificate')
  assert.equal(problems({ ...PUBLIC, region: 'eu-west-1' }).certificateArn, 'certificateRegion')
  assert.equal(problems({ ...PUBLIC, allowedCidrs: '0.0.0.0/33' }).allowedCidrs, 'cidr')
  assert.equal(problems(filled({ smtpHost: 'smtp.example.com' })).smtpFromEmail, 'email')
  assert.equal(problems(filled({ profile: '' })).profile, 'profile')
  assert.equal(problems(filled({ instanceType: 'medium' })).instanceType, 'instanceType')
  assert.equal(problems(filled({ instanceType: '' })).instanceType, 'missing')
  assert.equal(problems(filled({ instanceType: 'c7i.xlarge' })).instanceType, undefined)
  // a private file never carries the public-only values, even if the user typed them before switching back
  assert.deepEqual(ruleViolations(parameterFile({ ...PUBLIC, exposure: 'private' })), [])
})

test('commands use the user\'s own profile and Region, and the script and outputs exist', () => {
  const run = commands(PUBLIC)
  for (const command of [run.whoami, run.deploy, run.verify, run.cleanup, run.instanceId, run.forwardWeb, run.forwardApi, run.dnsTarget]) assert.match(command, /--profile my-test\b/)
  for (const command of [run.deploy, run.verify, run.cleanup]) assert.match(command, /^bash multica-cp\.sh multica-params\.json (deploy|verify|cleanup) --profile my-test --region us-west-2$/)
  // the files ship inside the app (review A-2): the copy command points at the app's own deploy/ folder, which exists here
  assert.equal(run.getFiles, 'cp -R "${KIROCREW_HOME:-$HOME/.kiro/crew}/apps/agent-space-multica/deploy/multica-control-plane" ~/multica-control-plane && cd ~/multica-control-plane')
  assert.ok(existsSync(new URL(`../../${TEMPLATE_DIR}/multica-cp.sh`, import.meta.url)))
  const script = readFileSync(new URL('../../deploy/multica-control-plane/multica-cp.sh', import.meta.url), 'utf8')
  assert.match(script, /--profile\) PROFILE=/); assert.match(script, /--region\) REGION=/)
  for (const output of ['InstanceId', 'LoadBalancerDnsName', 'MulticaUrl', 'WebUrl']) assert.match(TEMPLATE, new RegExp(`\\n  ${output}:\\n`))
  assert.equal(consoleUrl('us-west-2'), 'https://us-west-2.console.aws.amazon.com/cloudformation/home?region=us-west-2#/stacks/create')
  assert.deepEqual(connectValues(PRIVATE), { multicaUrl: 'http://127.0.0.1:8080', webUrl: 'http://127.0.0.1:3000' })
  assert.deepEqual(connectValues(PUBLIC), { multicaUrl: 'https://multica.example.com', webUrl: 'https://multica.example.com' })
  // the template's MulticaUrl output says the same
  assert.match(TEMPLATE, /'http:\/\/127\.0\.0\.1:8080'/); assert.match(TEMPLATE, /'https:\/\/\$\{DomainName\}'/)
})

test('private mode: Multica\'s configured web origin, the WebUrl output and the guide are one address (review A-1)', () => {
  const origin = TEMPLATE.match(/- WebOrigin: !If \[IsPublic, !Sub 'https:\/\/\$\{DomainName\}', '([^']+)'\]/)?.[1]
  const webUrl = TEMPLATE.split('\n  WebUrl:\n')[1].match(/Value: !If \[IsPublic, !Sub 'https:\/\/\$\{DomainName\}', '([^']+)'\]/)?.[1]
  assert.equal(origin, PRIVATE_WEB); assert.equal(webUrl, PRIVATE_WEB)
  assert.equal(connectValues(PRIVATE).webUrl, PRIVATE_WEB)
  assert.ok(commands(PRIVATE).forwardWeb.includes('"localPortNumber":["3000"]'))
  assert.doesNotMatch(TEMPLATE, /\/\/localhost/)
  for (const lang of ['en', 'zh-CN'] as const) assert.doesNotMatch(JSON.stringify(CATALOGS[lang].dw), /\/\/localhost/)
})

test('the guide names template parameters verbatim in both languages', () => {
  for (const lang of ['en', 'zh-CN'] as const) {
    const f = CATALOGS[lang].dw.fields
    for (const name of ['DeploymentName', 'AdminEmail', 'InstanceType', 'DomainName', 'CertificateArn', 'SmtpHost', 'SmtpPasswordSecretArn']) assert.equal(f[name[0].toLowerCase() + name.slice(1)].label, name, `${lang}: ${name}`)
    assert.ok(f.allowedCidrs.label.startsWith('AllowedCidrs'), `${lang}: AllowedCidrs`)
  }
})
