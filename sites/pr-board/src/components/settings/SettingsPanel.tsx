import type { FC, ReactElement } from 'react'
import { useEffect, useRef, useState } from 'react'
import { isColumnShown, moveColumn, orderToKeep } from '../../board/columns.ts'
import type { Column } from '../../board/columns.ts'
import { groupsToText, parseGroupLines } from '../../board/groups.ts'
import { moveReviewerGroup, REVIEWER_GROUPS } from '../../board/reviewers.ts'
import { BUILD_DEFAULTS } from '../../config.ts'
import type { Rules } from '../../model/rules.ts'
import { parseList } from '../../names.ts'
import { checkRepositoryList } from '../../repository.ts'
import {
  DEFAULT_SETTINGS,
  DENSITIES,
  isValidStaleDays,
  LABEL_CHOICES,
  MAX_STALE_DAYS,
  MIN_STALE_DAYS,
  REFRESH_INTERVALS,
  REVIEW_COLUMNS,
  THEMES,
} from '../../settings.ts'
import type { Settings } from '../../settings.ts'
import { TOKEN_HELP_URL } from '../common/ids.ts'
import { FilterSettings } from './FilterSettings.tsx'

const FIELD_IDS = {
  repositories: 'repos-input',
  repositoriesError: 'repos-error',
  groups: 'groups-input',
  groupsError: 'groups-error',
  bots: 'extra-bots',
  reviewerOrder: 'reviewer-order-label',
  token: 'token-input',
}

// The repositories in the address, the ones the data has, and how to change the address.
export interface RepositorySettings {
  requested: string[]
  available: string[]
  onChange: (repos: string[]) => void
}

export interface SettingsPanelProps {
  settings: Settings
  onChange: (settings: Settings) => void
  token: string
  setToken: (value: string) => void
  refreshing: boolean
  onRefresh: (token: string) => void
  // The columns the board offers, shown or hidden.
  columns: Column[]
  repositories: RepositorySettings
  canResetWidths: boolean
  onResetWidths: () => void
  // Opens the setup wizard, which shows these choices with pictures.
  onOpenWizard: () => void
}

export const SettingsPanel: FC<SettingsPanelProps> = ({
  settings,
  onChange,
  token,
  setToken,
  refreshing,
  onRefresh,
  columns,
  repositories,
  canResetWidths,
  onResetWidths,
  onOpenWizard,
}) => {
  const { rules } = settings
  const [staleDraft, setStaleDraft] = useState(String(rules.staleDays))
  const [botsDraft, setBotsDraft] = useState(rules.extraBots.join(', '))
  const [tokenDraft, setTokenDraft] = useState('')
  const [reposDraft, setReposDraft] = useState(repositories.requested.join(', '))
  const [reposError, setReposError] = useState<string | null>(null)
  const [groupsDraft, setGroupsDraft] = useState(groupsToText(settings.repoGroups))
  const [groupsError, setGroupsError] = useState<string | null>(null)
  useEffect(() => setStaleDraft(String(rules.staleDays)), [rules.staleDays])
  useEffect(() => setBotsDraft(rules.extraBots.join(', ')), [rules.extraBots])
  useEffect(() => setReposDraft(repositories.requested.join(', ')), [repositories.requested])
  useEffect(() => setGroupsDraft(groupsToText(settings.repoGroups)), [settings.repoGroups])

  const setRules = (changes: Partial<Rules>): void => onChange({ ...settings, rules: { ...rules, ...changes } })
  const repositoriesChanged = (repos: string[]): boolean =>
    repos.join(',').toLowerCase() !== repositories.requested.join(',').toLowerCase()
  // The settings the list fields would give, or null while a field holds a mistake; unchanged fields keep their value.
  const fromDrafts = (): Settings | null => {
    const groups = parseGroupLines(groupsDraft)
    if ('error' in groups) {
      return null
    }
    const bots = parseList(botsDraft)
    return {
      ...settings,
      rules: {
        ...rules,
        extraBots: bots.join(',') === rules.extraBots.join(',') ? rules.extraBots : bots,
      },
      repoGroups: groupsToText(groups.groups) === groupsToText(settings.repoGroups)
        ? settings.repoGroups
        : groups.groups,
    }
  }
  const changed = (next: Settings): boolean =>
    next.rules.extraBots !== rules.extraBots
    || next.repoGroups !== settings.repoGroups
  // Escape or a click outside closes the panel before a field loses focus, so what was typed applies on the way out.
  const flush = useRef(() => {
    // The render assigns the draft-flushing callback before cleanup can call it.
  })
  flush.current = () => {
    const next = fromDrafts()
    if (next && changed(next)) {
      onChange(next)
    }
    const repos = checkRepositoryList(reposDraft)
    if ('repos' in repos && repositoriesChanged(repos.repos)) {
      repositories.onChange(repos.repos)
    }
  }
  useEffect(() => () => flush.current(), [])
  const changeStale = (text: string): void => {
    setStaleDraft(text)
    const days = Number(text)
    if (isValidStaleDays(days)) {
      setRules({ staleDays: days })
    }
  }
  // An invalid list stays in the field with the reason and changes nothing.
  const commitRepos = (): void => {
    const result = checkRepositoryList(reposDraft)
    if ('error' in result) {
      setReposError(result.error)
      return
    }
    setReposError(null)
    setReposDraft(result.repos.join(', '))
    // Applying the same list again would rebuild the whole board for nothing.
    if (repositoriesChanged(result.repos)) {
      repositories.onChange(result.repos)
    }
  }
  // Groups span lines, so Enter adds a line; they apply on blur or Ctrl+Enter, and a wrong line changes nothing.
  const commitGroups = (): void => {
    const result = parseGroupLines(groupsDraft)
    if ('error' in result) {
      setGroupsError(result.error)
      return
    }
    setGroupsError(null)
    if (groupsToText(result.groups) !== groupsToText(settings.repoGroups)) {
      onChange({ ...settings, repoGroups: result.groups })
    }
  }
  const resetAll = (): void => {
    onChange({
      ...DEFAULT_SETTINGS,
      repoGroups: BUILD_DEFAULTS.groups,
      rules: { ...DEFAULT_SETTINGS.rules, extraBots: BUILD_DEFAULTS.bots },
    })
    repositories.onChange([])
    setReposError(null)
    setGroupsError(null)
  }
  // Lists apply on blur or Enter, and only when they changed, so a blur alone does not rebuild the board.
  const commitBots = (): void => {
    const bots = parseList(botsDraft)
    if (bots.join(',') !== rules.extraBots.join(',')) {
      setRules({ extraBots: bots })
    }
  }
  // The order covers every column, including Repository while one repository hides it.
  const moveTo = (id: string, step: -1 | 1): void =>
    onChange({
      ...settings,
      columnOrder: orderToKeep(moveColumn(settings.columnOrder, id, step, columns.map((col) => col.id))),
    })
  const toggleColumn = (id: string): void =>
    onChange({
      ...settings,
      hiddenColumns: settings.hiddenColumns.includes(id)
        ? settings.hiddenColumns.filter((c) => c !== id)
        : settings.hiddenColumns.concat(id),
    })
  const saveToken = (): void => {
    const value = tokenDraft.trim()
    if (!value || refreshing) {
      return
    }
    setToken(value)
    setTokenDraft('')
    onRefresh(value)
  }

  return (
    <div className="menu settings-panel" role="dialog" aria-label="Settings">
      <section>
        <h2>Repositories</h2>
        <p className="hint">
          As <code>owner/name</code>, separated by commas or spaces. Empty shows every repository of the data.
        </p>
        <label className="sr-only" htmlFor={FIELD_IDS.repositories}>Repositories</label>
        <textarea
          id={FIELD_IDS.repositories}
          className="text-field"
          rows={2}
          value={reposDraft}
          autoComplete="off"
          placeholder={repositories.available.join(', ')}
          aria-invalid={!!reposError}
          aria-describedby={reposError ? FIELD_IDS.repositoriesError : undefined}
          onChange={(e) => setReposDraft(e.target.value)}
          onBlur={commitRepos}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              commitRepos()
            }
          }}
        />
        {reposError ? <p id={FIELD_IDS.repositoriesError} className="field-error" role="alert">{reposError}</p> : null}
        <label className="stacked-field" htmlFor={FIELD_IDS.groups}>Repository groups</label>
        <p className="hint">
          One per line: <code>Name: owner/name, owner/name</code>. A leading <code>*</code>{' '}
          checks the group when the board opens. They fill the Repositories menu on the board, stay in this browser, and
          travel in the page address.
        </p>
        <textarea
          id={FIELD_IDS.groups}
          className="text-field"
          rows={3}
          value={groupsDraft}
          autoComplete="off"
          placeholder="Backend: acme/widgets, acme/gadgets"
          aria-invalid={!!groupsError}
          aria-describedby={groupsError ? FIELD_IDS.groupsError : undefined}
          onChange={(e) => setGroupsDraft(e.target.value)}
          onBlur={commitGroups}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              commitGroups()
            }
          }}
        />
        {groupsError ? <p id={FIELD_IDS.groupsError} className="field-error" role="alert">{groupsError}</p> : null}
      </section>
      <section>
        <h2>Attention rules</h2>
        <label className="inline-field">
          Stale after
          <input
            type="number"
            min={MIN_STALE_DAYS}
            max={MAX_STALE_DAYS}
            step={1}
            value={staleDraft}
            onChange={(e) => changeStale(e.target.value)}
            onBlur={() => setStaleDraft(String(rules.staleDays))}
          />
          days
        </label>
        <label>
          <input
            type="checkbox"
            checked={rules.checkTitle}
            onChange={() => setRules({ checkTitle: !rules.checkTitle })}
          />
          Title follows Conventional Commits
        </label>
        <label>
          <input
            type="checkbox"
            checked={rules.requireIssue}
            onChange={() => setRules({ requireIssue: !rules.requireIssue })}
          />
          Linked issue or GitHub Project
        </label>
        <label className="stacked-field" htmlFor={FIELD_IDS.bots}>Extra bot logins</label>
        <input
          id={FIELD_IDS.bots}
          className="text-field"
          value={botsDraft}
          placeholder="login, login"
          autoComplete="off"
          onChange={(e) => setBotsDraft(e.target.value)}
          onBlur={commitBots}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              commitBots()
            }
          }}
        />
      </section>
      <FilterSettings criteria={rules.areaCriteria} onChange={(areaCriteria) => setRules({ areaCriteria })} />
      <section>
        <div className="section-head">
          <h2>View</h2>
          <button type="button" className="btn ghost" onClick={onOpenWizard}>Setup wizard</button>
        </div>
        <SettingChoices
          label="Theme"
          choices={THEMES}
          value={settings.theme}
          onChange={(theme) => onChange({ ...settings, theme })}
        />
        <SettingChoices
          label="Density"
          choices={DENSITIES}
          value={settings.density}
          onChange={(density) => onChange({ ...settings, density })}
        />
        <SettingChoices
          label="Labels"
          choices={LABEL_CHOICES}
          value={settings.showLabels}
          onChange={(showLabels) => onChange({ ...settings, showLabels })}
        />
        <SettingChoices
          label="Review column"
          choices={REVIEW_COLUMNS}
          value={settings.reviewColumn}
          onChange={(reviewColumn) => onChange({ ...settings, reviewColumn })}
        />
        <span className="stacked-field" id={FIELD_IDS.reviewerOrder}>Reviewers order</span>
        <p className="hint">
          When the Review column lists reviewers, these groups come in this order. Move them with the arrows.
        </p>
        <ol className="column-options" aria-labelledby={FIELD_IDS.reviewerOrder}>
          {settings.reviewerOrder.map((group, index) => {
            const [, label] = REVIEWER_GROUPS.find(([id]) => id === group)!
            return (
              <li key={group}>
                <span className="order-label">{label}</span>
                <button
                  type="button"
                  className="btn icon-only"
                  aria-label={`Move ${label} up`}
                  disabled={index === 0}
                  onClick={() =>
                    onChange({ ...settings, reviewerOrder: moveReviewerGroup(settings.reviewerOrder, group, -1) })}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="btn icon-only"
                  aria-label={`Move ${label} down`}
                  disabled={index === settings.reviewerOrder.length - 1}
                  onClick={() =>
                    onChange({ ...settings, reviewerOrder: moveReviewerGroup(settings.reviewerOrder, group, 1) })}
                >
                  ↓
                </button>
              </li>
            )
          })}
        </ol>
      </section>
      <section>
        <h2>Columns</h2>
        <p className="hint">
          Check the columns to show, and move them with the arrows. The order stays in this browser.
        </p>
        <ul className="column-options">
          {columns.map((col, index) => (
            <li key={col.id}>
              <label title={col.required ? 'This column is always shown' : undefined}>
                <input
                  type="checkbox"
                  checked={isColumnShown(col, settings.hiddenColumns)}
                  disabled={col.required}
                  onChange={() => toggleColumn(col.id)}
                />
                {col.label}
              </label>
              <button
                type="button"
                className="btn icon-only"
                aria-label={`Move ${col.label} up`}
                disabled={index === 0}
                onClick={() => moveTo(col.id, -1)}
              >
                ↑
              </button>
              <button
                type="button"
                className="btn icon-only"
                aria-label={`Move ${col.label} down`}
                disabled={index === columns.length - 1}
                onClick={() => moveTo(col.id, 1)}
              >
                ↓
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className="btn" disabled={!canResetWidths} onClick={onResetWidths}>
          Reset column widths
        </button>
      </section>
      <section>
        <h2>GitHub token</h2>
        <SettingChoices
          label="Load live data again"
          choices={REFRESH_INTERVALS}
          value={settings.refreshMinutes}
          onChange={(refreshMinutes) => onChange({ ...settings, refreshMinutes })}
        />
        {/* No <form>: browsers then offer to save the token as a password and sync it outside this browser. */}
        <div className="token-form">
          <p>
            Refresh queries GitHub directly with your personal token. It stays in this browser and is sent only to
            api.github.com.
          </p>
          <p>
            <a href={TOKEN_HELP_URL} target="_blank" rel="noopener">Create a fine-grained token</a>{' '}
            with public repository read access. No extra permissions are needed.
          </p>
          <label htmlFor={FIELD_IDS.token}>Token</label>
          <input
            id={FIELD_IDS.token}
            type="password"
            autoComplete="off"
            placeholder={token ? 'Saved. Paste a new one to replace it' : 'github_pat_…'}
            value={tokenDraft}
            onChange={(e) => setTokenDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                saveToken()
              }
            }}
          />
          <div className="actions">
            <button
              type="button"
              className="btn primary"
              disabled={!tokenDraft.trim() || refreshing}
              onClick={saveToken}
            >
              Save and refresh
            </button>
            {token ? <button type="button" className="btn" onClick={() => setToken('')}>Forget token</button> : null}
          </div>
        </div>
      </section>
      <div className="settings-foot">
        <span className="muted">
          Saved in this browser. The page address carries repository choices, author filters, and customized detection
          criteria.
        </span>
        <button type="button" className="btn" onClick={resetAll}>Reset to defaults</button>
      </div>
    </div>
  )
}

interface SettingChoicesProps<Value extends string | number | boolean> {
  label: string
  choices: [Value, string][]
  value: Value
  onChange: (value: Value) => void
}

// A generic component, so a function declaration: FC takes no type parameters.
function SettingChoices<Value extends string | number | boolean>(
  { label, choices, value, onChange }: SettingChoicesProps<Value>,
): ReactElement {
  return (
    <div className="setting-row">
      <span>{label}</span>
      <div className="segmented" role="group" aria-label={label}>
        {choices.map(([choice, label]) => (
          <button
            key={label}
            type="button"
            aria-pressed={value === choice}
            onClick={() => onChange(choice)}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  )
}
