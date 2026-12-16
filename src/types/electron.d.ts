// Extends the global Window interface with the IPC bridge
// exposed by Electron's preload script

import type { PathData, JumpCheck, JumpResult, LadderData, EvidenceEntry, TutorModeInfo, TutorCheck, FreshnessReport, LessonHit } from './index'

declare global {
  interface Window {
    api: {
      window: {
        minimize: () => Promise<void>
        maximize: () => Promise<void>
        close: () => Promise<void>
        isMaximized: () => Promise<boolean>
      }
      licence: {
        state: () => Promise<import('./index').LicenceState>
        activate: (token: string) => Promise<{ success: boolean; error?: string }>
        claimOwner: (pastedKey?: string) => Promise<{ success: boolean; error?: string; cancelled?: boolean }>
        openLink: (url: string) => Promise<{ ok: boolean }>
      }
      owner: {
        overview: () => Promise<import('./index').OwnerOverview>
        unlockFile: () => Promise<import('./index').OwnerResult>
        unlockSaved: () => Promise<import('./index').OwnerResult>
        unlockPasted: (keyText: string) => Promise<import('./index').OwnerResult>
        lock: () => Promise<{ success: boolean }>
        issueNew: (input: import('./index').OwnerIssueInput) => Promise<import('./index').OwnerResult<import('./index').IssuedLicence>>
        renew: (id: string, lifetime?: boolean) => Promise<import('./index').OwnerResult<import('./index').IssuedLicence>>
        setPayment: (id: string, month: string, paid: boolean) => Promise<import('./index').OwnerResult>
        updateCustomer: (id: string, patch: { name?: string; contact?: string; code?: string; notes?: string }) => Promise<import('./index').OwnerResult>
        deleteCustomer: (id: string) => Promise<import('./index').OwnerResult>
        updateSettings: (patch: { graceDays?: number; defaultAmount?: number | null }) => Promise<import('./index').OwnerResult>
        export: (format: 'xlsx' | 'csv') => Promise<import('./index').OwnerResult<{ path: string }>>
        backup: () => Promise<import('./index').OwnerResult<{ path: string }>>
      }
      auth: {
        register: (params: any) => Promise<any>
        login: (params: any) => Promise<any>
        validateSession: (token: string) => Promise<{ valid: boolean; user: any }>
        logout: (token: string) => Promise<any>
        updateProfile: (userId: string, updates: any) => Promise<any>
        changePassword: (userId: string, currentPassword: string, newPassword: string) => Promise<any>
        setSecurityQuestion: (userId: string, question: string, answer: string) => Promise<any>
        getSecurityQuestion: (email: string) => Promise<any>
        resetPassword: (email: string, answer: string, newPassword: string) => Promise<any>
      }
      progress: {
        dashboard: (userId: string) => Promise<any>
        skills: (userId: string) => Promise<any>
        skillMap: (userId: string) => Promise<any>
        rank: (userId: string) => Promise<any>
        memory: (userId: string, options?: any) => Promise<any>
        achievements: (userId: string) => Promise<any>
      }
      lessons: {
        list: (userId: string, module?: string) => Promise<any[]>
        get: (userId: string, lessonId: string) => Promise<any>
        start: (userId: string, lessonId: string) => Promise<any>
        search: (userId: string, query: string) => Promise<LessonHit[]>
        complete: (userId: string, lessonId: string, timeSpentS?: number) => Promise<any>
        onCourseComplete: (cb: (c: { module: string; lessons: number }) => void) => () => void
      }
      transfer: {
        export: (userId: string, passphrase: string) => Promise<{ success: boolean; cancelled?: boolean; savedTo?: string; error?: string }>
        pick: () => Promise<{ success: boolean; cancelled?: boolean; name?: string; error?: string }>
        restore: (passphrase: string) => Promise<{ success: boolean; user?: any; token?: string; restored?: number; error?: string }>
      }
      notes: {
        get: (userId: string, lessonId: string) => Promise<{ body: string; updated_at: string | null }>
        save: (userId: string, lessonId: string, body: string) => Promise<{ success: boolean; error?: string }>
      }
      explain: {
        get: (userId: string, lessonId: string) => Promise<any>
        submit: (userId: string, lessonId: string, text: string) => Promise<any>
        confirm: (userId: string, lessonId: string) => Promise<{ success: boolean }>
        selfTest: (userId: string) => Promise<{ available: boolean; allOk?: boolean; results?: { label: string; expect: 'pass' | 'fail'; got: 'pass' | 'fail'; ok: boolean }[] }>
      }
      path: {
        get: (userId: string) => Promise<PathData | null>
        gate: (userId: string, phaseId: string, evidence: string) => Promise<{ success: boolean; reason?: 'unavailable' | 'locked' | 'invalid' | 'short' }>
        setStrict: (userId: string, on: boolean) => Promise<{ success: boolean }>
        jump: (userId: string, lessonId: string) => Promise<JumpCheck | null>
        jumpGo: (userId: string, lessonId: string, answers?: Array<{ ref: string; choice: number }>, go?: boolean) => Promise<JumpResult>
      }
      tutor: {
        modes: () => Promise<TutorModeInfo[]>
        selfTest: (userId: string, full?: boolean) => Promise<TutorCheck | null>
      }
      evidence: {
        list: () => Promise<EvidenceEntry[]>
      }
      freshness: {
        report: () => Promise<FreshnessReport>
      }
      ladder: {
        get: (userId: string) => Promise<LadderData>
      }
      fieldwork: {
        get: (userId: string, lessonId: string) => Promise<any>
        list: (userId: string) => Promise<any[]>
        save: (userId: string, lessonId: string, did: string, learned: string) => Promise<{ success: boolean; reason?: string }>
        delete: (userId: string, lessonId: string) => Promise<{ success: boolean }>
      }
      review: {
        due: (userId: string) => Promise<any>
        answer: (userId: string, questionId: string, answer: number) => Promise<any>
      }
      placement: {
        get: (userId: string) => Promise<any>
        submit: (userId: string, answers: Record<string, number>) => Promise<any>
      }
      quizzes: {
        submit: (userId: string, lessonId: string, answers: number[]) => Promise<any>
      }
      exercises: {
        get: (exerciseId: string) => Promise<any>
        submit: (params: any) => Promise<any>
        hint: (exerciseId: string, hintLevel: number) => Promise<any>
      }
      sql: {
        execute: (sandboxId: string, query: string, userId: string) => Promise<any>
        loadDataset: (sandboxId: string, datasetId: string, type: 'bundled' | 'imported', userId: string) => Promise<any>
        history: (userId: string, limit?: number) => Promise<any[]>
        datasets: (userId: string) => Promise<any>
        schema: (sandboxId: string, userId: string) => Promise<{ success: boolean; tables: Record<string, string[]> }>
        closeSandbox: (sandboxId: string) => Promise<any>
      }
      userdb: {
        list: (userId: string) => Promise<{ id: string; name: string; created_at: string; updated_at: string; size_bytes: number; table_count: number }[]>
        create: (userId: string, name: string) => Promise<{ success: boolean; database?: any; error?: string }>
        rename: (userId: string, dbId: string, name: string) => Promise<{ success: boolean; error?: string }>
        delete: (userId: string, dbId: string) => Promise<{ success: boolean; error?: string }>
        describe: (userId: string, dbId: string) => Promise<{ success: boolean; name?: string; error?: string; tables?: { name: string; row_count: number; columns: { name: string; type: string; pk: boolean; notnull: boolean }[] }[] }>
        export: (userId: string, dbId: string) => Promise<{ success: boolean; cancelled?: boolean; savedTo?: string; error?: string }>
      }
      files: {
        pick: () => Promise<{ canceled: boolean; path?: string }>
        import: (userId: string, filePath: string, fileName: string) => Promise<any>
        profile: (userId: string, datasetId: string) => Promise<any>
        delete: (userId: string, datasetId: string) => Promise<any>
      }
      ai: {
        chat: (params: any) => Promise<any>
        onChunk: (cb: (c: { streamId: string; delta?: string; reset?: boolean }) => void) => () => void
        exerciseFeedback: (params: any) => Promise<any>
        saveKey: (userId: string, provider: string, key: string) => Promise<any>
        hasKey: (userId: string, provider: string) => Promise<{ has_key: boolean }>
        getProvider: (userId: string) => Promise<{ provider: string }>
        setProvider: (provider: string) => Promise<any>
        listModels: (userId: string, provider: string) => Promise<{ success: boolean; models?: string[]; selected?: string; error?: string }>
        usage: (userId: string) => Promise<{ today: number; week: number; month: number }>
      }
      progress_backup: {
        export: (userId: string) => Promise<{ success: boolean; cancelled?: boolean; savedTo?: string; databases?: number; databases_skipped?: number; error?: string }>
        import: (userId: string) => Promise<{ success: boolean; cancelled?: boolean; added?: number; skipped?: number; error?: string }>
        status: (userId: string) => Promise<{ lessons_complete: number; last_saved: string | null; days_since: number | null; due: boolean }>
      }
      settings: {
        get: (key: string) => Promise<{ value: string | null }>
        set: (key: string, value: string) => Promise<any>
        getAll: () => Promise<Record<string, string>>
        getVersion: () => Promise<{ version: string }>
      }
      projects: {
        list: (userId: string) => Promise<any[]>
        get: (userId: string, projectId: string) => Promise<any>
        create: (params: any) => Promise<any>
        update: (params: any) => Promise<any>
        delete: (userId: string, projectId: string) => Promise<any>
      }
      portfolio: {
        list: (userId: string) => Promise<any[]>
        create: (params: any) => Promise<any>
        delete: (userId: string, itemId: string) => Promise<any>
        export: (userId: string, projectId: string, format: 'pdf' | 'docx' | 'pptx') => Promise<any>
        openFile: (filePath: string) => Promise<any>
      }
      updater: {
        check: () => Promise<any>
        onChecking: (cb: () => void) => void
        onProgress: (cb: (progress: any) => void) => void
      }
      admin: {
        check: (userId: string) => Promise<{ is_admin: boolean }>
        usersList: (requesterId: string) => Promise<{ users: any[] }>
        userDetail: (requesterId: string, targetUserId: string) => Promise<any>
        resetUserProgress: (requesterId: string, targetUserId: string) => Promise<{ success: boolean; error?: string }>
        setAdmin: (requesterId: string, targetUserId: string, isAdmin: boolean) => Promise<{ success: boolean; error?: string }>
        deleteUser: (requesterId: string, targetUserId: string) => Promise<{ success: boolean; error?: string }>
        contentStats: (requesterId: string) => Promise<any>
        systemInfo: (requesterId: string) => Promise<any>
      }
    }
  }
}

export {}
