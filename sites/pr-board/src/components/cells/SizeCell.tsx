import type { FC } from 'react'
import { useContext } from 'react'
import ancientBehemothPng from '../../assets/homm3/ancient-behemoth.png'
import archMagePng from '../../assets/homm3/arch-mage.png'
import archangelPng from '../../assets/homm3/archangel.png'
import azureDragonPng from '../../assets/homm3/azure-dragon.png'
import blackDragonPng from '../../assets/homm3/black-dragon.png'
import centaurCaptainPng from '../../assets/homm3/centaur-captain.png'
import cerberusPng from '../../assets/homm3/cerberus.png'
import crusaderPng from '../../assets/homm3/crusader.png'
import crystalDragonPng from '../../assets/homm3/crystal-dragon.png'
import cyclopsKingPng from '../../assets/homm3/cyclops-king.png'
import dreadKnightPng from '../../assets/homm3/dread-knight.png'
import efreetSultanPng from '../../assets/homm3/efreet-sultan.png'
import faerieDragonPng from '../../assets/homm3/faerie-dragon.png' // codespell:ignore faerie
import goblinPng from '../../assets/homm3/goblin.png'
import grandElfPng from '../../assets/homm3/grand-elf.png'
import gremlinPng from '../../assets/homm3/gremlin.png'
import halberdierPng from '../../assets/homm3/halberdier.png'
import harpyHagPng from '../../assets/homm3/harpy-hag.png'
import impPng from '../../assets/homm3/imp.png'
import ironGolemPng from '../../assets/homm3/iron-golem.png'
import marksmanPng from '../../assets/homm3/marksman.png'
import masterGremlinPng from '../../assets/homm3/master-gremlin.png'
import medusaQueenPng from '../../assets/homm3/medusa-queen.png'
import mightyGorgonPng from '../../assets/homm3/mighty-gorgon.png'
import minotaurKingPng from '../../assets/homm3/minotaur-king.png'
import nagaQueenPng from '../../assets/homm3/naga-queen.png'
import peasantPng from '../../assets/homm3/peasant.png'
import powerLichPng from '../../assets/homm3/power-lich.png'
import royalGriffinPng from '../../assets/homm3/royal-griffin.png'
import rustDragonPng from '../../assets/homm3/rust-dragon.png'
import skeletonWarriorPng from '../../assets/homm3/skeleton-warrior.png'
import thunderbirdPng from '../../assets/homm3/thunderbird.png'
import titanPng from '../../assets/homm3/titan.png'
import vampireLordPng from '../../assets/homm3/vampire-lord.png'
import wolfRaiderPng from '../../assets/homm3/wolf-raider.png'
import zombiePng from '../../assets/homm3/zombie.png'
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
                <ul className="size-events" aria-label="HoMM3 events">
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
