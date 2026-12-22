export type SandboxCategory =
  'players' | 'survival' | 'enemies' | 'resources' | 'world' | 'building' | 'other'

export interface SandboxOption {
  key: string
  type: 'boolean' | 'number' | 'select'
  label: string
  description: string
  category: SandboxCategory
  defaultValue: boolean | number
  min?: number
  max?: number
  options?: Array<{ value: number; label: string }>
}

const bool = (
  key: string,
  label: string,
  category: SandboxCategory,
  ...args: [value: boolean, description?: string]
): SandboxOption => {
  const [value, description = label] = args

  return { key, label, category, type: 'boolean', defaultValue: value, description }
}

const num = (
  key: string,
  label: string,
  category: SandboxCategory,
  ...args: [value: number, min?: number, max?: number, description?: string]
): SandboxOption => {
  const [value, min, max, description = label] = args

  return { key, label, category, type: 'number', defaultValue: value, min, max, description }
}

const select = (
  key: string,
  label: string,
  category: SandboxCategory,
  ...args: [value: number, labels: string[], start?: number]
): SandboxOption => {
  const [value, labels, start = 0] = args

  return {
    key,
    label,
    category,
    type: 'select',
    defaultValue: value,
    description: label,
    options: labels.map((entry, index) => ({ value: index + start, label: entry })),
  }
}

export const sandboxOptions: SandboxOption[] = [
  select('GameDifficulty', 'Difficulty', 'world', 1, ['Normal', 'Hard', 'Apocalypse'], 1),
  bool(
    'HardcoreMode',
    'One Life',
    'players',
    false,
    'Death is permanent; difficulty forced to Apocalypse.',
  ),
  bool('AllowLocalOnlyMods', 'Local Cosmetic Mods', 'other', true),
  bool(
    'LootRespawnEnabled',
    'Loot Respawn',
    'resources',
    false,
    'Resources respawn except furniture. Object overlaps possible.',
  ),
  bool('PowerSocketsOffAtNight', 'Power Off at Night', 'world', true),
  select('DayNightCycleState', 'Day/Night Cycle', 'world', 0, [
    'Normal',
    'Always Day',
    'Always Night',
  ]),
  num('DayNightCycleSpeedMultiplier', 'Time Speed', 'world', 1, 0.1, 3),
  select(
    'WeatherFrequency',
    'Weather Frequency',
    'world',
    3,
    ['Never', 'Rare', 'Normal', 'Often', 'Daily'],
    1,
  ),
  num('SinkRefillRate', 'Sink Refill Rate', 'resources', 1, 0, 10),
  num('FoodSpoilSpeedMultiplier', 'Food Spoil Speed', 'survival', 1, 0, 2),
  num('RefrigerationEffectivenessMultiplier', 'Refrigeration Effectiveness', 'survival', 1, 0, 2),
  bool('StorageByTag', 'Storage Type Restrictions', 'building', true),
  num(
    'StructuralSupportLimit',
    'Structural Support Limit',
    'building',
    5,
    undefined,
    undefined,
    '0 disables limit. Official range not specified.',
  ),
  select('BridgeSupports', 'Bridge Supports', 'building', 2, ['None', '1', '2']),
  bool('HomeWorlds', 'Home Worlds', 'world', true),
  bool('InvisibleRadiation', 'Invisible Radiation', 'survival', false),
  bool('TaintedSinkWater', 'Tainted Sink Water', 'survival', false),
  bool('RadiationDealsDamage', 'Radiation Damage', 'survival', false),
  num('EnemySpawnRate', 'Enemy Spawn Rate', 'enemies', 1, 0.5, 3),
  num('EnemyHealthMultiplier', 'Enemy Health', 'enemies', 1, 0.75, 3),
  num('EnemyPlayerDamageMultiplier', 'Enemy Player Damage', 'enemies', 1, 0.25, 3),
  num('EnemyDeployableDamageMultiplier', 'Enemy Deployable Damage', 'enemies', 1, 0, 5),
  num('DetectionSpeedMultiplier', 'Detection Speed', 'enemies', 1, 0.1, 3),
  select('EnemyAccuracy', 'Enemy Accuracy', 'enemies', 2, [
    'Very Low',
    'Low',
    'Normal',
    'High',
    'Precise',
  ]),
  bool('ApocalypticAbilities', 'Apocalyptic Abilities', 'enemies', false),
  bool('MaximizeEnemySpawns', 'Maximize Enemy Spawns', 'enemies', false),
  num('DamageToAlliesMultiplier', 'Friendly Fire Damage', 'players', 0.5, 0, 3),
  num('HungerSpeedMultiplier', 'Hunger Speed', 'survival', 1, 0, 2),
  num('ThirstSpeedMultiplier', 'Thirst Speed', 'survival', 1, 0, 2),
  num('FatigueSpeedMultiplier', 'Fatigue Speed', 'survival', 1, 0, 2),
  num('ContinenceSpeedMultiplier', 'Toilet Need Speed', 'survival', 1, 0, 2),
  num('BonusPerkPoints', 'Bonus Perk Points', 'players', 0),
  num('PlayerXPGainMultiplier', 'XP Gain', 'players', 1, 0, 3),
  num('ItemStackSizeMultiplier', 'Stack Size', 'resources', 1, 1, 30),
  num('ItemWeightMultiplier', 'Item Weight', 'players', 1, 0, 5),
  num('ItemDurabilityMultiplier', 'Item Durability', 'resources', 1, 0.1, 10),
  num('DurabilityLossOnDeathMultiplier', 'Durability Loss on Death', 'players', 0.1, 0, 1),
  bool('ShowDeathMessages', 'Death Messages', 'players', true),
  bool('AllowRecipeSharing', 'Recipe Sharing', 'players', true),
  bool('AllowPagers', 'Pagers', 'players', true),
  bool('AllowTransmog', 'Armor Transmog', 'players', true),
  bool('DisableResearchMinigame', 'Disable Research Minigame', 'players', false),
  select('DeathPenalties', 'Death Penalties', 'players', 1, [
    'Keep All',
    'Equipment and Quick Slots',
    'Quick Slots Only',
    'Equipment Only',
    'Lose All',
    'Destroy All',
  ]),
  select('FirstTimeStartingWeapon', 'Starting Weapon', 'players', 0, [
    'None',
    'Shiv',
    'Table Leg',
    'Kitchen Knife',
    'Club',
    'Pipe',
    'Random',
  ]),
  bool('HostAccessPlayerCorpses', 'Host Access Corpse Bags', 'players', true),
  bool('AllowCharacterReset', 'Character Reset', 'players', true),
  num('BaseInventorySize', 'Base Inventory Size', 'players', 12),
  bool('PlayerFurnitureDestruction', 'Player Furniture Destruction', 'building', false),
  bool('AllowIronMode', 'Iron Mode Class', 'players', true, 'Requires One Life mode.'),
]

export const CATEGORIES: Record<SandboxCategory, string> = {
  players: 'Players & Characters',
  survival: 'Survival',
  enemies: 'Enemies',
  resources: 'Resources',
  world: 'World',
  building: 'Building',
  other: 'Other',
}
