import type { FC } from 'react'
import { useContext } from 'react'
import ancientBehemothPng from '../../assets/creatures/ancient-behemoth.png'
import archMagePng from '../../assets/creatures/arch-mage.png'
import archangelPng from '../../assets/creatures/archangel.png'
import azureDragonPng from '../../assets/creatures/azure-dragon.png'
import blackDragonPng from '../../assets/creatures/black-dragon.png'
import centaurCaptainPng from '../../assets/creatures/centaur-captain.png'
import cerberusPng from '../../assets/creatures/cerberus.png'
import crusaderPng from '../../assets/creatures/crusader.png'
import crystalDragonPng from '../../assets/creatures/crystal-dragon.png'
import cyclopsKingPng from '../../assets/creatures/cyclops-king.png'
import dreadKnightPng from '../../assets/creatures/dread-knight.png'
import efreetSultanPng from '../../assets/creatures/efreet-sultan.png'
import faerieDragonPng from '../../assets/creatures/faerie-dragon.png' // codespell:ignore faerie
import goblinPng from '../../assets/creatures/goblin.png'
import grandElfPng from '../../assets/creatures/grand-elf.png'
import gremlinPng from '../../assets/creatures/gremlin.png'
import halberdierPng from '../../assets/creatures/halberdier.png'
import harpyHagPng from '../../assets/creatures/harpy-hag.png'
import impPng from '../../assets/creatures/imp.png'
import ironGolemPng from '../../assets/creatures/iron-golem.png'
import marksmanPng from '../../assets/creatures/marksman.png'
import masterGremlinPng from '../../assets/creatures/master-gremlin.png'
import medusaQueenPng from '../../assets/creatures/medusa-queen.png'
import mightyGorgonPng from '../../assets/creatures/mighty-gorgon.png'
import minotaurKingPng from '../../assets/creatures/minotaur-king.png'
import nagaQueenPng from '../../assets/creatures/naga-queen.png'
import peasantPng from '../../assets/creatures/peasant.png'
import powerLichPng from '../../assets/creatures/power-lich.png'
import royalGriffinPng from '../../assets/creatures/royal-griffin.png'
import rustDragonPng from '../../assets/creatures/rust-dragon.png'
import skeletonWarriorPng from '../../assets/creatures/skeleton-warrior.png'
import thunderbirdPng from '../../assets/creatures/thunderbird.png'
import titanPng from '../../assets/creatures/titan.png'
import vampireLordPng from '../../assets/creatures/vampire-lord.png'
import wolfRaiderPng from '../../assets/creatures/wolf-raider.png'
import zombiePng from '../../assets/creatures/zombie.png'
import { PrNameContext } from '../../context.ts'
import { usePopover } from '../../hooks/usePopover.ts'
import { formatSizeTooltip, formatTierLabel } from '../../model/size.ts'
import type { DerivedPullRequest } from '../../types.ts'

const SIZE_POPOVER_PX = 320
const LOC_FORMAT = new Intl.NumberFormat('en-US')

const UNIT_ICONS: Record<string, string> = {
  'peasant': peasantPng,
  'imp': impPng,
  'gremlin': gremlinPng,
  'goblin': goblinPng,
  'master-gremlin': masterGremlinPng,
  'centaur-captain': centaurCaptainPng,
  'skeleton-warrior': skeletonWarriorPng,
  'halberdier': halberdierPng,
  'marksman': marksmanPng,
  'harpy-hag': harpyHagPng,
  'wolf-raider': wolfRaiderPng,
  'zombie': zombiePng,
  'royal-griffin': royalGriffinPng,
  'cerberus': cerberusPng,
  'grand-elf': grandElfPng,
  'iron-golem': ironGolemPng,
  'vampire-lord': vampireLordPng,
  'crusader': crusaderPng,
  'arch-mage': archMagePng,
  'medusa-queen': medusaQueenPng,
  'mighty-gorgon': mightyGorgonPng,
  'minotaur-king': minotaurKingPng,
  'thunderbird': thunderbirdPng,
  'power-lich': powerLichPng,
  'dread-knight': dreadKnightPng,
  'naga-queen': nagaQueenPng,
  'efreet-sultan': efreetSultanPng,
  'cyclops-king': cyclopsKingPng,
  'archangel': archangelPng,
  'black-dragon': blackDragonPng,
  'titan': titanPng,
  'ancient-behemoth': ancientBehemothPng,
  'faerie-dragon': faerieDragonPng, // codespell:ignore faerie
  'rust-dragon': rustDragonPng,
  'crystal-dragon': crystalDragonPng,
  'azure-dragon': azureDragonPng,
}

const formatLoc = (count: number): string => LOC_FORMAT.format(count)

interface SizeCellProps {
  pr: DerivedPullRequest
}

export const SizeCell: FC<SizeCellProps> = ({ pr }) => {
  const prName = useContext(PrNameContext)
  const { open, position, ref, toggle } = usePopover(SIZE_POPOVER_PX)
  const { size } = pr
  const icon = UNIT_ICONS[size.unit.id] || peasantPng
  const tooltip = formatSizeTooltip(size)
  const accessibleName = `PR size ${size.size}, ${formatLoc(size.loc)} lines, ${size.unit.name} on ${prName}. Show details`
  return (
    <div className="size-wrap" ref={ref}>
      <button
        type="button"
        className="size-btn"
        aria-expanded={open}
        aria-label={accessibleName}
        title={tooltip}
        onClick={toggle}
      >
        <img className="size-unit-img" src={icon} alt="" width={29} height={32} />
        <span className="size-meta">
          <span className={`pill short ${size.tone}`}>{size.size}</span>
          <span className="size-loc mono">{formatLoc(size.loc)}</span>
        </span>
      </button>
      {open
        ? (
          <div className="popover size-popover" role="dialog" aria-label={`PR size of ${prName}`} style={position}>
            <div className="size-card-head">
              <img className="size-unit-large" src={icon} alt={size.unit.name} width={58} height={64} />
              <div className="size-card-title">
                <strong>{size.unit.name}</strong>
                <div className="size-tier-line">
                  <span className={`pill short ${size.tone}`}>{size.size}</span>
                  <span className="muted">{formatTierLabel(size.level)}</span>
                </div>
              </div>
            </div>
            <div className="size-stats mono">
              {formatLoc(size.loc)} LoC (<span className="loc-add">+{formatLoc(size.additions)}</span> /{' '}
              <span className="loc-del">−{formatLoc(size.deletions)}</span>)
            </div>
            {size.excludedLoc > 0
              ? (
                <p className="muted size-excluded">
                  {formatLoc(size.totalLoc)} total LoC (+{formatLoc(size.totalAdditions)} / −
                  {formatLoc(size.totalDeletions)}) including lockfiles
                </p>
              )
              : null}
            <p className="size-lore">{size.unit.tooltip}</p>
            {size.achievements.length > 0
              ? (
                <ul className="size-events" aria-label="Creature events">
                  {size.achievements.map((event) => <li key={event}>{event}</li>)}
                </ul>
              )
              : null}
            <a className="popover-footer" href={`${pr.url}/files`} target="_blank" rel="noopener">
              Open changed files on GitHub
            </a>
          </div>
        )
        : null}
    </div>
  )
}
