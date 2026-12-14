import { LogIn, LogOut, RefreshCw, UserRound } from 'lucide-react'
import { ACCOUNT_URL, PRIVACY_URL, signInUrl } from '../sync/config'
import { isSignedIn, signOut, useSync, type SyncStatus } from '../sync/state'
import { Popover } from './Popover'

const STATUS: Partial<Record<SyncStatus, string>> = {
  starting: 'Syncing',
  syncing: 'Syncing',
  synced: 'Synced',
  offline: 'Offline · changes will sync when you’re back online',
  error: 'Not synced yet. Retrying.',
}

const SIGN_IN_TITLE = 'Boards are saved in this browser. If you sign in to sync, they are also stored with your account.'

/** "Sign in to sync" when signed out; account, status and sign out when signed in. Nothing when the build has no sync. */
export function SyncMenuItems({ close }: { close?: () => void }) {
  const status = useSync((s) => s.status)
  if (status === 'hidden') return null
  if (!isSignedIn(status))
    return (
      <>
        <div className="my-1 h-px bg-[var(--border)]" />
        <a className="menu-item" href={signInUrl()} title={SIGN_IN_TITLE}>
          <span className="text-[var(--muted)]">
            <LogIn size={16} />
          </span>
          Sign in to sync
        </a>
      </>
    )
  return (
    <>
      <div className="my-1 h-px bg-[var(--border)]" />
      <AccountPanel close={close} />
    </>
  )
}

function AccountPanel({ close }: { close?: () => void }) {
  const { status, email, stopped } = useSync()
  return (
    <div className="flex flex-col">
      <div className="px-[9px] py-[7px] text-[12px] leading-snug">
        {email && <div className="truncate font-medium text-[var(--text)]">{email}</div>}
        {stopped === 'appDeleted' ? (
          <p className="mt-0.5 text-[var(--muted)]">
            Sync is off: vibeboard data was deleted from your account. You can restore it from your{' '}
            <a className="underline" href={ACCOUNT_URL} target="_blank" rel="noreferrer">
              account page
            </a>{' '}
            for 30 days.
          </p>
        ) : stopped === 'accountDeleting' ? (
          <p className="mt-0.5 text-[var(--muted)]">
            Your account is set to be deleted.{' '}
            <a className="underline" href={ACCOUNT_URL} target="_blank" rel="noreferrer">
              Manage account
            </a>
          </p>
        ) : (
          <div className="mt-0.5 text-[var(--muted)]" role="status">
            {STATUS[status] ?? ''}
          </div>
        )}
        <p className="mt-1.5 text-[var(--muted)]">
          Boards are saved in this browser and also stored with your account.{' '}
          <a className="underline" href={PRIVACY_URL} target="_blank" rel="noreferrer">
            Privacy
          </a>
        </p>
      </div>
      <a className="menu-item" href={ACCOUNT_URL} target="_blank" rel="noreferrer" onClick={close}>
        <span className="text-[var(--muted)]">
          <UserRound size={16} />
        </span>
        Manage account and data
      </a>
      <button
        className="menu-item"
        title="Signs you out of all praneeth-rdy apps on this device. Your boards stay in this browser."
        onClick={() => {
          close?.()
          void signOut()
        }}
      >
        <span className="text-[var(--muted)]">
          <LogOut size={16} />
        </span>
        <span className="flex flex-col">
          Sign out
          <span className="text-[11px] text-[var(--muted)]">Signs out of all praneeth-rdy apps on this device. Boards stay here.</span>
        </span>
      </button>
    </div>
  )
}

/** Dashboard header entry: a quiet link when signed out, an account button when signed in. */
export function SyncHeaderButton() {
  const status = useSync((s) => s.status)
  if (status === 'hidden') return null
  if (!isSignedIn(status))
    return (
      <a className="rounded-md px-2 py-1 text-[13px] text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--text)]" href={signInUrl()} title={SIGN_IN_TITLE}>
        Sign in to sync
      </a>
    )
  const busy = status === 'syncing' || status === 'starting'
  return (
    <Popover
      align="end"
      className="w-72"
      trigger={(_, toggle) => (
        <button className="tool-btn h-8 w-8" onClick={toggle} aria-label="Account and sync" title={STATUS[status] ?? 'Account'}>
          {busy ? <RefreshCw size={16} className="motion-safe:animate-spin" /> : <UserRound size={16} />}
        </button>
      )}
    >
      {(close) => <AccountPanel close={close} />}
    </Popover>
  )
}
