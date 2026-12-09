// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
// "No Multica yet?" (0.4.6; now the deploy wizard's Multica flows): what it generates from the user's answers. The app never calls AWS and holds no AWS
// credentials: it only turns the answers into the CloudFormation parameter file, the commands the user runs with their
// own --profile, and the console link. Pure, so tests check it against deploy/multica-control-plane/template.yaml.

import { instanceTypeProblem } from './instanceType.ts'

export type Exposure = 'private' | 'public'

export interface FromZeroInput {
  deploymentName: string
  adminEmail: string
  exposure: Exposure
  region: string
  profile: string
  instanceType: string
  domainName: string
  certificateArn: string
  allowedCidrs: string
  smtpHost: string
  smtpPort: string
  smtpUsername: string
  smtpFromEmail: string
  smtpPasswordSecretArn: string
}

export const DEFAULT_INPUT: FromZeroInput = {
  deploymentName: 'demo', adminEmail: '', exposure: 'private', region: 'us-west-2', profile: '', instanceType: 't3.medium',
  domainName: '', certificateArn: '', allowedCidrs: '', smtpHost: '', smtpPort: '587', smtpUsername: '', smtpFromEmail: '',
  smtpPasswordSecretArn: '',
}

/** Template parameter <- input field. Every key is a template parameter (a test compares this with the template). */
export const TEMPLATE_PARAMS: ReadonlyArray<readonly [string, keyof FromZeroInput]> = [
  ['DeploymentName', 'deploymentName'], ['AdminEmail', 'adminEmail'], ['ExposureMode', 'exposure'], ['InstanceType', 'instanceType'],
  ['DomainName', 'domainName'], ['CertificateArn', 'certificateArn'], ['AllowedCidrs', 'allowedCidrs'],
  ['SmtpHost', 'smtpHost'], ['SmtpPort', 'smtpPort'], ['SmtpUsername', 'smtpUsername'], ['SmtpFromEmail', 'smtpFromEmail'],
  ['SmtpPasswordSecretArn', 'smtpPasswordSecretArn'],
]
export const SMTP_PORTS = ['25', '465', '587', '2465', '2587'] as const

/** The same AllowedPattern values as the template (a test reads them from template.yaml). */
export const PATTERNS = {
  DeploymentName: /^[a-z][a-z0-9-]{2,30}$/,
  AdminEmail: /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/,
  DomainName: /^$|^([a-z0-9-]+\.)+[a-z]{2,}$/,
  CertificateArn: /^$|^arn:aws[a-z-]*:acm:[a-z0-9-]+:\d{12}:certificate\/[0-9a-f-]+$/,
  SmtpHost: /^[A-Za-z0-9.-]*$/,
  SmtpUsername: /^[A-Za-z0-9@._+=-]*$/,
  SmtpFromEmail: /^$|^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/,
  SmtpPasswordSecretArn: /^$|^arn:aws[a-z-]*:secretsmanager:[a-z0-9-]+:\d{12}:secret:.+$/,
} as const
export const REGION = /^[a-z]{2}(-[a-z]+)+-\d$/
export const PROFILE = /^[A-Za-z0-9_.+-]{1,64}$/
export const CIDR = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}\/([0-9]|[12]\d|3[0-2])$/

const cidrs = (value: string): string[] => value.split(/[\s,]+/).map((item) => item.trim()).filter(Boolean)

/** Field -> problem code; empty when the template (Rules and AllowedPattern) will accept the parameters. */
export function problems(input: FromZeroInput): Partial<Record<keyof FromZeroInput, string>> {
  const out: Partial<Record<keyof FromZeroInput, string>> = {}
  if (!PATTERNS.DeploymentName.test(input.deploymentName)) out.deploymentName = 'name'
  if (!PATTERNS.AdminEmail.test(input.adminEmail)) out.adminEmail = input.adminEmail && input.adminEmail !== input.adminEmail.toLowerCase() ? 'lowercase' : 'email'
  if (!REGION.test(input.region)) out.region = 'region' // nosemgrep: detect-redos -- each group starts with '-' and holds no '-', so matching is linear; input is a short Region name
  if (!PROFILE.test(input.profile)) out.profile = 'profile'
  const type = instanceTypeProblem(input.instanceType)
  if (type) out.instanceType = type
  if (input.exposure === 'public') {
    if (!input.domainName || !PATTERNS.DomainName.test(input.domainName)) out.domainName = 'domain'
    if (!input.certificateArn || !PATTERNS.CertificateArn.test(input.certificateArn)) out.certificateArn = 'certificate'
    else if (input.certificateArn.split(':')[3] !== input.region) out.certificateArn = 'certificateRegion'
    if (cidrs(input.allowedCidrs).some((item) => !CIDR.test(item))) out.allowedCidrs = 'cidr'
  }
  if (input.smtpHost) {
    if (!PATTERNS.SmtpHost.test(input.smtpHost)) out.smtpHost = 'smtpHost'
    if (!input.smtpFromEmail || !PATTERNS.SmtpFromEmail.test(input.smtpFromEmail)) out.smtpFromEmail = 'email'
    if (!PATTERNS.SmtpUsername.test(input.smtpUsername)) out.smtpUsername = 'smtpUsername'
    if (!PATTERNS.SmtpPasswordSecretArn.test(input.smtpPasswordSecretArn)) out.smtpPasswordSecretArn = 'secretArn'
  }
  return out
}

/** The CloudFormation parameter file (create-stack format). Public-only and SMTP values are left out when not used, so
 *  private parameters never trip the template's PrivateTakesNoPublicSettings rule. */
export function parameterFile(input: FromZeroInput): Array<{ ParameterKey: string; ParameterValue: string }> {
  const skip = new Set<string>()
  if (input.exposure === 'private') ['DomainName', 'CertificateArn', 'AllowedCidrs'].forEach((key) => skip.add(key))
  if (!input.smtpHost) ['SmtpHost', 'SmtpPort', 'SmtpUsername', 'SmtpFromEmail', 'SmtpPasswordSecretArn'].forEach((key) => skip.add(key))
  return TEMPLATE_PARAMS.filter(([key, field]) => !skip.has(key) && (input[field] !== '' || key === 'ExposureMode'))
    .map(([key, field]) => ({ ParameterKey: key, ParameterValue: key === 'AllowedCidrs' ? cidrs(input.allowedCidrs).join(',') : String(input[field]) }))
}

export const PARAM_FILE_NAME = 'multica-params.json'
/** The template and the script ship inside the app (deploy/multica-control-plane/), so every install has them; the guide
 *  copies them out of the app directory first, so an app update never touches the user's parameter file. */
export const TEMPLATE_DIR = 'deploy/multica-control-plane'
export const WORK_DIR = '~/multica-control-plane'
const SCRIPT = 'bash multica-cp.sh'
/** Private mode: the web origin Multica is configured with, the address the guide tells you to open and the template's
 *  WebUrl output are this one value (a test checks all three). */
export const PRIVATE_WEB = 'http://127.0.0.1:3000'
export const PRIVATE_API = 'http://127.0.0.1:8080'

/** Every command the guide shows, with the user's own profile and Region. */
export function commands(input: FromZeroInput) {
  const aws = `--profile ${input.profile || '<your-profile>'} --region ${input.region}`
  const stack = `multica-${input.deploymentName}`
  return {
    // KIROCREW_HOME when set, else Kiro Crew's default data directory; apps/<id>/ is where Kiro Crew installs an app
    getFiles: `cp -R "\${KIROCREW_HOME:-$HOME/.kiro/crew}/apps/agent-space-multica/${TEMPLATE_DIR}" ${WORK_DIR} && cd ${WORK_DIR}`,
    whoami: `aws sts get-caller-identity --profile ${input.profile || '<your-profile>'}`,
    deploy: `${SCRIPT} ${PARAM_FILE_NAME} deploy ${aws}`,
    verify: `${SCRIPT} ${PARAM_FILE_NAME} verify ${aws}`,
    cleanup: `${SCRIPT} ${PARAM_FILE_NAME} cleanup ${aws}`,
    instanceId: `aws cloudformation describe-stacks --stack-name ${stack} --query "Stacks[0].Outputs[?OutputKey=='InstanceId'].OutputValue" --output text ${aws}`,
    // private mode: one terminal per port, keep them open while you use Multica
    forwardWeb: `aws ssm start-session --target <instance-id> --document-name AWS-StartPortForwardingSession --parameters '{"portNumber":["3000"],"localPortNumber":["3000"]}' ${aws}`, // nosemgrep: html-in-template-string, missing-template-string-indicator -- a shell command to copy; <instance-id> is a placeholder and {...} is JSON
    forwardApi: `aws ssm start-session --target <instance-id> --document-name AWS-StartPortForwardingSession --parameters '{"portNumber":["8080"],"localPortNumber":["8080"]}' ${aws}`, // nosemgrep: html-in-template-string, missing-template-string-indicator -- a shell command to copy; <instance-id> is a placeholder and {...} is JSON
    loginCode: `aws ssm start-session --target <instance-id> ${aws}`, // nosemgrep: html-in-template-string -- a shell command to copy; <instance-id> is a placeholder
    loginCodeOnHost: `sudo bash -c 'cd /srv/multica/config && docker compose logs backend | grep "Verification code for"'`,
    dnsTarget: `aws cloudformation describe-stacks --stack-name ${stack} --query "Stacks[0].Outputs[?OutputKey=='LoadBalancerDnsName'].OutputValue" --output text ${aws}`,
  }
}

/** The console's "create stack" page in that Region (upload template.yaml there and type the same values). */
export const consoleUrl = (region: string): string =>
  `https://${region}.console.aws.amazon.com/cloudformation/home?region=${encodeURIComponent(region)}#/stacks/create`

/** What the Connect page needs once the stack is up (the template's MulticaUrl / WebUrl outputs). */
export function connectValues(input: FromZeroInput): { multicaUrl: string; webUrl: string } {
  if (input.exposure === 'public') return { multicaUrl: `https://${input.domainName}`, webUrl: `https://${input.domainName}` }
  return { multicaUrl: PRIVATE_API, webUrl: PRIVATE_WEB }
}
