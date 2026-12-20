import { useState, useCallback, useRef } from 'react'
import { useAuthStore } from '../store'
import type { ChatMessage } from '../types'

export interface InstructorContext {
  type: 'general' | 'lesson' | 'exercise' | 'playground' | 'simulation'
  lesson?: string
  exercise?: string
  code?: string
  error?: string
  dataset_info?: string
  /** How the tutor should answer this message (see the tutor modes in InstructorPanel). */
  mode?: string
}

export interface UseInstructorReturn {
  messages: ChatMessage[]
  loading: boolean
  error: string | null
  /** The tutor could not be reached by any provider: show a gentle note, the lesson carries on. */
  unavailable: boolean
  conversationId: string | null
  sendMessage: (text: string, context?: InstructorContext) => Promise<void>
  getExerciseFeedback: (params: ExerciseFeedbackParams) => Promise<string | null>
  clearConversation: () => void
  hasApiKey: boolean
  setHasApiKey: (v: boolean) => void
}

export interface ExerciseFeedbackParams {
  exercise_prompt: string
  user_answer: string
  solution: string
  is_correct: boolean
  skill: string
  context: InstructorContext
}

const WORK_CLIP = 3000

/**
 * What the tutor receives for a message. The learner sees their own words; the tutor also gets, explicitly, which exercise this is
 * (after switching exercises the earlier chat is about another one) and the code in the editor, so "look at my work" is about the
 * work on screen and not about whatever the conversation said before.
 */
export function withCurrentWork(text: string, ctx: InstructorContext | undefined, lastExercise: { current: string | null }): string {
  if (!ctx || ctx.type !== 'exercise') return text
  let out = text
  if (ctx.exercise) {
    if (lastExercise.current && lastExercise.current !== ctx.exercise) out = `[The student has moved to a different exercise: "${ctx.exercise}". Earlier messages were about another exercise.]\n${out}`
    lastExercise.current = ctx.exercise
  }
  const code = (ctx.code ?? '').trim().slice(0, WORK_CLIP)
  if (code && !text.includes(code.slice(0, 40))) out += `\n\n[The student's current code in the editor:\n${code}\n]`
  return out
}

export function useInstructor(initialContext?: InstructorContext): UseInstructorReturn {
  const { user } = useAuthStore()
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  const [hasApiKey, setHasApiKey] = useState(false)
  const conversationIdRef = useRef<string | null>(null)
  const lastExerciseRef = useRef<string | null>(null)

  const sendMessage = useCallback(async (text: string, context?: InstructorContext) => {
    if (!user) return
    setLoading(true)
    setError(null)
    setUnavailable(false)

    const userMsg: ChatMessage = {
      id: Date.now().toString(),
      role: 'user',
      content: text,
      timestamp: new Date().toISOString(),
    }
    setMessages(prev => [...prev, userMsg])

    // The answer is shown as it arrives: a placeholder tutor message grows with each piece and is replaced by the final text.
    const streamId = `s${Date.now()}${Math.random().toString(36).slice(2, 8)}`
    const live = `live-${streamId}`
    let text_ = ''
    const stop = window.api.ai.onChunk((c) => {
      if (c.streamId !== streamId) return
      if (c.reset) { text_ = ''; setMessages(prev => prev.filter(m => m.id !== live)); return }
      if (!c.delta) return
      text_ += c.delta
      const now = text_
      setMessages(prev => prev.some(m => m.id === live)
        ? prev.map(m => (m.id === live ? { ...m, content: now } : m))
        : [...prev, { id: live, role: 'assistant', content: now, timestamp: new Date().toISOString() }])
    })

    try {
      const result = await window.api.ai.chat({
        userId: user.id,
        conversationId: conversationIdRef.current,
        message: withCurrentWork(text, context ?? initialContext, lastExerciseRef),
        history: messages.map(m => ({ role: m.role, content: m.content })),
        context: context ?? initialContext ?? { type: 'general' },
        streamId,
      })

      if (!conversationIdRef.current && result.conversationId) {
        conversationIdRef.current = result.conversationId
      }

      if (result.success) {
        const assistantMsg: ChatMessage = {
          id: (Date.now() + 1).toString(),
          role: 'assistant',
          content: result.message,
          timestamp: new Date().toISOString(),
        }
        setMessages(prev => [...prev.filter(m => m.id !== live), assistantMsg])
      } else {
        setError(result.error ?? 'AI response failed.')
        setUnavailable(!!result.unavailable)
        setMessages(prev => prev.filter(m => m.id !== userMsg.id && m.id !== live))
      }
    } catch (err: any) {
      setError(err.message ?? 'Network error.')
      setMessages(prev => prev.filter(m => m.id !== userMsg.id && m.id !== live))
    } finally {
      stop()
      setLoading(false)
    }
  }, [user, messages, initialContext])

  const getExerciseFeedback = useCallback(async (params: ExerciseFeedbackParams): Promise<string | null> => {
    if (!user) return null
    try {
      const result = await window.api.ai.exerciseFeedback({
        userId: user.id,
        ...params,
      })
      if (result.success) {
        const msg: ChatMessage = {
          id: Date.now().toString(),
          role: 'assistant',
          content: result.message,
          timestamp: new Date().toISOString(),
        }
        setMessages(prev => [...prev, msg])
        return result.message
      }
      setError(result.error ?? 'Could not get feedback.')
      setUnavailable(!!result.unavailable)
      return null
    } catch (err: any) {
      setError(err?.message ?? 'Network error getting feedback.')
      return null
    }
  }, [user])

  const clearConversation = useCallback(() => {
    setMessages([])
    setError(null)
    setUnavailable(false)
    conversationIdRef.current = null
  }, [])

  return {
    messages,
    loading,
    error,
    unavailable,
    conversationId: conversationIdRef.current,
    sendMessage,
    getExerciseFeedback,
    clearConversation,
    hasApiKey,
    setHasApiKey,
  }
}
