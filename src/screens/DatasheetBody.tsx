import type { Ability, Datasheet, GameId } from '@/data/model'
import { SPECIAL_SAVE_LABEL, STAT_COLUMNS } from '@/data/games'
import { WeaponTable } from './WeaponTable'
import { Marked } from './Marked'
import './Datasheets.css'

/** The stat table's columns: the game's line, then its special save. */
const columnsOf = (game: GameId) => [
  ...STAT_COLUMNS[game].map(([key, label]) => [key, label.toUpperCase()] as const),
  ['invSv', SPECIAL_SAVE_LABEL[game].toUpperCase()] as const,
]

/** "Casting value 6", "Chanting value 4": what an AoS spell or prayer needs. */
function valueLabel(ability: Ability): string | undefined {
  if (ability.value === undefined) return undefined
  if (ability.valueType === 'Spell') return `Casting value ${ability.value}`
  if (ability.valueType === 'Prayer') return `Chanting value ${ability.value}`
  if (ability.valueType === 'Command') return `${ability.value} CP`
  return String(ability.value)
}

/** When an ability is used and what it is, as chips beside its name (AoS prints both on the warscroll). */
export function AbilityChips({ ability }: { ability: Ability }) {
  const value = valueLabel(ability)
  return (
    <>
      {ability.timing && <span className="rule-chip rule-chip--timing">{ability.timing}</span>}
      {ability.reaction && <span className="rule-chip">Reaction</span>}
      {value && <span className="rule-chip">{value}</span>}
      {ability.keywords?.map((k) => (
        <span key={k} className="rule-chip rule-chip--group">
          {k}
        </span>
      ))}
    </>
  )
}

function Pricing({ sheet, game }: { sheet: Datasheet; game: GameId }) {
  if (game === 'aos') {
    const costs = sheet.pricing?.[0]?.costs ?? []
    if (costs.length === 0) return <p className="sheet__meta">No points of its own.</p>
    return (
      <ul className="sheet__pricing">
        <li>
          {costs.map((cost, i) => (
            <span key={cost.models} className="sheet__cost">
              {cost.models} model{cost.models === 1 ? '' : 's'}
              {i > 0 ? ' (reinforced)' : ''}: {cost.points} pts
            </span>
          ))}
        </li>
      </ul>
    )
  }
  if (!sheet.pricing || sheet.pricing.length === 0) {
    return sheet.basePoints === undefined ? null : (
      <p className="sheet__meta">{sheet.basePoints} pts (BSData base cost)</p>
    )
  }
  return (
    <ul className="sheet__pricing">
      {sheet.pricing.map((band) => (
        <li key={`${band.from}-${band.to ?? 'up'}`}>
          <span className="sheet__band">
            {band.label ??
              (band.to === undefined ? `${band.from}th unit onwards` : `units ${band.from}–${band.to}`)}
          </span>
          {band.costs.map((cost) => (
            <span key={cost.models} className="sheet__cost">
              {cost.models} model{cost.models === 1 ? '' : 's'}: {cost.points} pts
            </span>
          ))}
        </li>
      ))}
    </ul>
  )
}

/**
 * A datasheet written out in full: points, characteristics, weapons,
 * composition, abilities, attachment and keywords. The datasheet browser shows
 * it as a page; the add-unit picker shows it under a unit's "i" so a unit can
 * be read before it is added.
 */
export function DatasheetBody({
  sheet,
  abilities = sheet.abilities,
  stats = true,
  game = '40k',
}: {
  sheet: Datasheet
  /** Which game's words the sheet is written in (`data/games.ts`). */
  game?: GameId
  /** The abilities to list — the picker passes only those the army can use. */
  abilities?: readonly Ability[]
  /** The characteristics table; the picker row already shows a single profile's strip. */
  stats?: boolean
}) {
  return (
    <>
      <Pricing sheet={sheet} game={game} />
      {sheet.notes && <p className="sheet__meta">{sheet.notes}</p>}
      {sheet.legendsFrom && <p className="sheet__meta">Goes to Warhammer Legends on {sheet.legendsFrom}.</p>}

      {stats && sheet.stats.map((line) => (
        <div key={line.name} className="sheet__scroll">
          {sheet.stats.length > 1 && <p className="sheet__statName">{line.name}</p>}
          <table className="sheet__table sheet__table--stats">
            <thead>
              <tr>
                {columnsOf(game).map(([, label]) => (
                  <th key={label} scope="col">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                {columnsOf(game).map(([key, label]) => (
                  <td key={label}>{line[key] ?? '—'}</td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      ))}

      {/* The same table the builder and the table use, so a weapon's firing
          modes read as one weapon here too. */}
      <WeaponTable
        title="Ranged weapons"
        game={game}
        showCount={false}
        rows={sheet.weapons.filter((w) => w.kind === 'ranged').map((profile) => ({ profile, count: 0 }))}
      />
      <WeaponTable
        title="Melee weapons"
        game={game}
        showCount={false}
        rows={sheet.weapons.filter((w) => w.kind === 'melee').map((profile) => ({ profile, count: 0 }))}
      />

      {sheet.models.length > 0 && (
        <>
          <h3>Unit composition</h3>
          <ul className="sheet__plain">
            {sheet.models.map((model) => (
              <li key={model.id}>
                {model.name}
                {model.min !== undefined || model.max !== undefined
                  ? ` (${model.min ?? 0}–${model.max ?? '∞'})`
                  : ''}
              </li>
            ))}
          </ul>
        </>
      )}

      {abilities.length > 0 && (
        <>
          <h3>Abilities</h3>
          <dl className="sheet__abilities">
            {abilities.map((ability) => (
              <div key={ability.id}>
                <dt>
                  {ability.name}
                  {ability.group && <span className="rule-chip rule-chip--group">{ability.group}</span>}
                  <AbilityChips ability={ability} />
                  {ability.onlyWith && (
                    <span className="rule-chip rule-chip--detachment">Only with {ability.onlyWith.join(' or ')}</span>
                  )}
                  {ability.onlyWithAttached && (
                    <span className="rule-chip rule-chip--detachment">
                      {ability.onlyWithAttached.length > 0
                        ? `Only with ${ability.onlyWithAttached.join(' or ')} attached`
                        : 'Only with a character attached'}
                    </span>
                  )}
                </dt>
                <dd>{ability.text ? <Marked text={ability.text} /> : '—'}</dd>
              </div>
            ))}
          </dl>
        </>
      )}

      {(sheet.leaderTo?.length || sheet.supportTo?.length) && (
        <>
          <h3>Attachment</h3>
          {sheet.leaderTo?.length ? <p>Can lead: {sheet.leaderTo.join(', ')}</p> : null}
          {sheet.supportTo?.length ? <p>Can support: {sheet.supportTo.join(', ')}</p> : null}
        </>
      )}

      {sheet.regimentOptions && (
        <>
          <h3>Regiment options</h3>
          <p>{sheet.regimentOptions}</p>
        </>
      )}

      <h3>Keywords</h3>
      <p className="sheet__meta">{sheet.keywords.join(', ') || '—'}</p>
      {sheet.factionKeywords.length > 0 && (
        <p className="sheet__meta">Faction: {sheet.factionKeywords.join(', ')}</p>
      )}
    </>
  )
}
