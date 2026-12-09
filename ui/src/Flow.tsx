// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
// 0.4.6 flow grouping: one piece of work handed off in several steps. The backend says which flow a task belongs to and
// lists its steps (task.flow); this file only draws the mark on a card and the chain in the details.
import { feedbackRoundTaskId, flowName, TONE, type BoardTask } from './board'
import { feedbackExcerpt } from './feedbackWords'
import { useText } from './i18n'
import { useFeedbackWords } from './LaneFlow'

/** 0.5.4: 「含意见」 on a step whose current round your feedback started; the tooltip is the opening (the same read and
 *  page-memory cache as the status card and the lane chart). The cell is too small for the words themselves. */
function FeedbackMark({ taskId }: { taskId: string }) {
  const t = useText()
  const words = useFeedbackWords(taskId)
  const opening = words === undefined ? t.feedback.excerptLoading : words === null ? t.feedback.lineUnavailable : `“${feedbackExcerpt(words.text)}”`
  return <span className="ms-badge ms-flowsteps__feedback" title={t.feedback.markTitle(opening)}>{t.feedback.mark}</span>
}

/** 「流程 · 第 n 步」 on a card, in its flow's accent (mark), so the cards of one flow read as a group across columns. */
export function FlowChip({ task, mark }: { task: BoardTask; mark: number | undefined }) {
  const t = useText()
  const flow = task.flow
  if (!flow || !flow.step) return null
  return <span className="ms-flowchip" data-flow={mark ?? 0} data-tone={flow.needs_user ? 'warn' : undefined}
    title={t.flowGroup.chipTitle(flowName(flow), flow.step, flow.total_known)}>{t.flowGroup.chip(flow.step)}</span>
}

/** The details' chain: every step handed off so far, in order, each opening its own task; this task is marked. */
export function FlowSteps({ task, mark, onOpen, flowTasks }: { task: BoardTask; mark: number | undefined; onOpen: (ref: string, origin: HTMLElement) => void
  /** 0.5.4: the desk's cards, so another step's feedback round is marked too */
  flowTasks?: readonly BoardTask[] }) {
  const t = useText()
  const flow = task.flow
  if (!flow) return null
  const name = flowName(flow)
  const parent = flow.steps.find((step) => step.ref === flow.parent_ref)
  return <section className="ms-flowsteps" data-flow={mark ?? 0} aria-labelledby={`ms-flow-${task.ref}`}>
    <header className="ms-flowsteps__head">
      <h3 id={`ms-flow-${task.ref}`}>{t.flowGroup.named(name)}</h3>
      {flow.needs_user && <span className="ms-badge" data-tone="warn">{t.flowGroup.needsYou}</span>}
      {parent && <span className="ms-muted">{t.flowGroup.continues(parent.step)}</span>}
    </header>
    <ol className="ms-flowsteps__list" aria-label={t.flowGroup.stepsLabel(name)}>
      {flow.steps.map((step) => {
        const current = step.ref === task.ref
        const tone = step.status_code ? TONE[step.status_code] ?? 'idle' : 'off'
        const status = step.status_code ? t.statusWords(step.status_code).label : t.flowGroup.offDesk
        const stepTask = current ? task : flowTasks?.find((item) => item.ref === step.ref)
        const feedbackTask = stepTask ? feedbackRoundTaskId(stepTask) : null
        const body = <><span className="ms-flowsteps__n">{t.flowGroup.step(step.step)}</span>
          <span className="ms-flowsteps__title">{step.title}</span>
          <span className="ms-status" data-tone={tone}><span className="ms-dot" aria-hidden="true" />{status}</span>
          {current && <span className="ms-badge">{t.flowGroup.current}</span>}
          {feedbackTask && <FeedbackMark taskId={feedbackTask} />}</>
        return <li key={step.ref} data-current={current} data-needs={step.needs_user}>
          {current || !step.status_code ? <span className="ms-flowsteps__step" aria-current={current ? 'step' : undefined}>{body}</span>
            : <button type="button" className="ms-flowsteps__step" aria-label={`${t.flowGroup.open(step.step, step.title)} (${status}${feedbackTask ? ` · ${t.feedback.mark}` : ''})`} onClick={(event) => onOpen(step.ref, event.currentTarget)}>{body}</button>}
        </li>
      })}
    </ol>
    <p className="ms-muted ms-flowsteps__note">{t.flowGroup.knownSoFar(flow.total_known)}</p>
  </section>
}
