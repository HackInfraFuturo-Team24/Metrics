import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  chatRequestSchema,
  deriveSeed,
  detectRepeatedToolCall,
  escapeLike,
  estimateHaikuCostUsd,
  estimateSimulationBudget,
  friendlyError,
  mulberry32,
  QUICK_PANEL,
  quickPanelRequested,
  userAskedFor,
} from '../src/lib/agentic.ts'
import { project } from '../src/lib/flow.ts'

describe('agentic helpers', () => {
  it('generates deterministic sequences from mulberry32 and deriveSeed', () => {
    const seed = deriveSeed('Data center Quilicura|Quilicura')
    const a = mulberry32(seed)
    const b = mulberry32(seed)
    const seqA = Array.from({ length: 6 }, () => a())
    const seqB = Array.from({ length: 6 }, () => b())
    assert.deepEqual(seqA, seqB)
    assert.ok(seqA.every((n) => n >= 0 && n < 1))
  })

  it('escapes SQL LIKE wildcards', () => {
    assert.equal(escapeLike('100% _test\\x'), '100\\% \\_test\\\\x')
  })

  it('validates chat request payloads and rejects invalid roles or empty arrays', () => {
    const valid = chatRequestSchema.safeParse({
      messages: [{ id: 'm1', role: 'user', parts: [{ type: 'text', text: 'hola' }] }],
      hitl: true,
    })
    assert.equal(valid.success, true)

    const empty = chatRequestSchema.safeParse({ messages: [] })
    assert.equal(empty.success, false)

    const badRole = chatRequestSchema.safeParse({
      messages: [{ id: 'm1', role: 'tool', parts: [] }],
    })
    assert.equal(badRole.success, false)
  })

  it('triggers circuit breaker when the exact same tool call repeats beyond limit', () => {
    const steps = [
      { toolCalls: [{ toolName: 'buscarLugar', input: { texto: 'quilicura' } }] },
      { toolCalls: [{ toolName: 'buscarLugar', input: { texto: 'quilicura' } }] },
      { toolCalls: [{ toolName: 'buscarLugar', input: { texto: 'quilicura' } }] },
    ]
    assert.equal(detectRepeatedToolCall(steps, 2), 'buscarLugar')
    assert.equal(detectRepeatedToolCall(steps.slice(0, 2), 2), null)
  })

  it('estimates Haiku and simulation budgets', () => {
    const usd = estimateHaikuCostUsd(10_000, 2_000, 4_000)
    assert.ok(usd > 0 && usd < 1)
    const budget = estimateSimulationBudget({
      agentes: 200,
      rondas: 2,
      explicar: 200,
      valoresCount: 3,
      grupos: 1,
    })
    assert.equal(budget.subqCalls, 900)
    assert.equal(budget.haikuCalls, 200)
    assert.ok(budget.estimatedSeconds >= 60)
  })

  it('maps raw Postgres timeout errors into user-friendly Spanish notices', () => {
    const crossErr = friendlyError(
      'PostgresError: canceling statement due to statement timeout',
      'cross',
    )
    assert.ok(!crossErr.title.includes('PostgresError'))
    assert.ok(!crossErr.message.includes('PostgresError'))
    assert.equal(crossErr.tone, 'warn')
    assert.equal(crossErr.detail, 'PostgresError: canceling statement due to statement timeout')

    const simErr = friendlyError(
      'PostgresError: canceling statement due to statement timeout',
      'sim',
    )
    assert.equal(simErr.title, 'La consulta espacial tardó demasiado')
    assert.equal(simErr.tone, 'error')
    assert.equal(simErr.detail, 'PostgresError: canceling statement due to statement timeout')
  })

  it('sanitizes technical API errors while keeping user-facing Spanish messages and neutral cancellations', () => {
    const apiErr = friendlyError('SubQ 503: upstream unavailable', 'sim')
    assert.ok(!apiErr.message.includes('SubQ 503'))
    assert.equal(apiErr.detail, 'SubQ 503: upstream unavailable')

    const keyErr = friendlyError('Falta SUBQ_API_KEY en .env', 'sim')
    assert.equal(keyErr.tone, 'warn')
    assert.ok(!keyErr.message.includes('SUBQ_API_KEY'))
    assert.equal(keyErr.detail, 'Falta SUBQ_API_KEY en .env')

    const domainErr = friendlyError('«Providensia» no está entre las comunas de la RM.', 'sim')
    assert.equal(domainErr.message, '«Providensia» no está entre las comunas de la RM.')
    assert.equal(domainErr.detail, undefined)

    const cancelled = friendlyError('Cancelado por el usuario antes de ejecutar.', 'sim')
    assert.equal(cancelled.tone, 'neutral')
    assert.equal(cancelled.detail, undefined)

    const quick = friendlyError(
      'El usuario pidió una versión rápida primero: corre simularProyecto con agentes: 60 y rondas: 2.',
      'sim',
    )
    assert.equal(quick.tone, 'neutral')
    assert.equal(quick.title, 'Cambiado a panel rápido')
  })

  it('marks denied approvals as cancelled and tool output errors as failed', () => {
    const denied = {
      type: 'tool-simularProyecto',
      toolCallId: 'tc-2',
      state: 'output-denied',
      input: { proyecto: 'Parque', comuna: 'Ñuñoa' },
      approval: { id: 'apr-2', approved: false, reason: 'Cancelado por el usuario.' },
    }
    const failedOutput = {
      type: 'tool-simularProyecto',
      toolCallId: 'tc-3',
      state: 'output-available',
      input: { proyecto: 'Parque', comuna: 'Ñuñoa' },
      output: { error: 'PostgresError: canceling statement due to statement timeout' },
    }
    const flow = project([denied, failedOutput])
    assert.equal(flow.steps[0]?.state, 'cancelled')
    assert.equal(flow.steps[1]?.state, 'failed')
    assert.equal(
      flow.steps[1]?.error,
      'PostgresError: canceling statement due to statement timeout',
    )
  })

  it('projects approval-requested tool parts into flow.approvals with waiting state', () => {
    const part = {
      type: 'tool-simularProyecto',
      toolCallId: 'tc-1',
      state: 'approval-requested',
      input: { proyecto: 'Parque', comuna: 'Ñuñoa', agentes: 100, rondas: 2 },
      approval: { id: 'apr-1', requestReason: 'Confirmar' },
    }
    const flow = project([part])
    assert.equal(flow.approvals.length, 1)
    assert.equal(flow.shown.length, 0)
    assert.equal(flow.steps[0]?.state, 'waiting')
    assert.equal(flow.current?.id, 'tc-1')
  })
})

describe('friendlyError with a cold database link', () => {
  it('reads CONNECT_TIMEOUT as a connection problem', () => {
    const err = friendlyError('write CONNECT_TIMEOUT abc.hyperdrive.local:5432', 'tool')
    assert.equal(err.title, 'No se pudo conectar con el servicio')
  })
})

describe('Haiku 5.5 prices (platform.claude.com/docs/en/about-claude/pricing, 6 Dec 2026)', () => {
  it('uses $0.10 in, $0.01 cache hits and $0.50 out per million up to 100K prompt tokens', () => {
    assert.equal(estimateHaikuCostUsd(1_000_000 / 10, 0), 0.01)
    assert.equal(estimateHaikuCostUsd(50_000, 100_000, 50_000), 0.0505)
  })
  it('switches to $0.50 / $0.05 / $2.50 when the prompt is over 100K tokens', () => {
    assert.equal(estimateHaikuCostUsd(200_000, 10_000), 0.125)
    assert.equal(estimateHaikuCostUsd(200_000, 0, 100_000), 0.055)
  })
})

const ask = (approval) => ({
  id: 'a1',
  role: 'assistant',
  parts: [{ type: 'tool-simularProyecto', state: 'approval-responded', approval }],
})

describe('quick panel choice', () => {
  it('is read from the answer being continued', () => {
    assert.equal(
      quickPanelRequested([ask({ id: 'x', approved: false, reason: QUICK_PANEL.reason })]),
      true,
    )
  })
  it('does not apply to a plain cancel, an approval, or an earlier turn', () => {
    assert.equal(
      quickPanelRequested([
        ask({ id: 'x', approved: false, reason: 'Cancelado por el usuario antes de ejecutar.' }),
      ]),
      false,
    )
    assert.equal(quickPanelRequested([ask({ id: 'x', approved: true })]), false)
    const earlier = ask({ id: 'x', approved: false, reason: QUICK_PANEL.reason })
    assert.equal(quickPanelRequested([earlier, { id: 'u2', role: 'user', parts: [] }]), false)
  })
})

const said = (...texts) =>
  texts.map((text, i) => ({
    id: `m${i}`,
    role: i % 2 ? 'assistant' : 'user',
    parts: [{ type: 'text', text }],
  }))

describe('asking for approval only when the model chose to simulate', () => {
  it('skips approval when the person asked for a simulation', () => {
    assert.equal(
      userAskedFor(said('Simula qué pasa si el MUT suma 20 pisos'), 'simularProyecto'),
      true,
    )
    assert.equal(userAskedFor(said('¿Puedes simularlo con 60 agentes?'), 'simularProyecto'), true)
    assert.equal(
      userAskedFor(said('Valida la simulación con casos reales'), 'validarConCasosReales'),
      true,
    )
  })
  it('asks when the person only asked what would happen', () => {
    assert.equal(userAskedFor(said('¿Qué pasa si el MUT suma 20 pisos?'), 'simularProyecto'), false)
    assert.equal(userAskedFor(said('¿Qué tan confiable es esto?'), 'validarConCasosReales'), false)
  })
  it('reads the latest question, not an earlier one', () => {
    const turns = said('Simula el MUT con 20 pisos', 'Listo.', '¿Y si fueran 40 pisos?')
    assert.equal(userAskedFor(turns, 'simularProyecto'), false)
  })
})

describe('friendlyError for a malformed tool call', () => {
  it('does not show the raw validation error', () => {
    const err = friendlyError(
      'AI_InvalidToolInputError: Invalid input for tool simularProyecto: AI_TypeValidationError: Type validation failed',
      'sim',
    )
    assert.equal(err.title, 'El asistente armó mal el pedido')
  })
})
