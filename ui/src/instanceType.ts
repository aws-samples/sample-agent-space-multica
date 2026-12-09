// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
// The instance type is typed in, not picked from a list (the deploy wizard). The pages only check its shape, with the
// very pattern the three templates' InstanceType AllowedPattern uses since #35 (tests/deploywizard.test.ts reads the
// templates and compares the string). Whether the type exists in the Region is left to CloudFormation, so a type that
// is not offered there fails at the deploy step.
export const INSTANCE_TYPE_PATTERN = /^[a-z][a-z0-9-]*[0-9][a-z0-9-]*\.[a-z0-9][a-z0-9-]*$/

// shortcut: Graviton families are told apart by their name (a1, or a "g" after the generation digit: t4g, m7gd, c7gn,
// g5g). Every image these templates use is x86_64, so EC2 refuses to launch an ARM type and the stack rolls back; a
// warning, not a block. Upgrade to a list from the EC2 API only if a family ever breaks this naming.
const ARM = /^(a1|[a-z]+[0-9]+[a-z]*g[a-z]*)\./

export const isArmInstanceType = (value: string): boolean => ARM.test(value.trim())

/** 'missing' | 'instanceType' (wrong shape) | null. */
export function instanceTypeProblem(value: string): 'missing' | 'instanceType' | null {
  const type = value.trim()
  if (!type) return 'missing'
  return INSTANCE_TYPE_PATTERN.test(type) ? null : 'instanceType'
}
