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
  select('GameDifficulty', 'Сложность', 'world', 1, ['Нормальная', 'Сложная', 'Апокалипсис'], 1),
  bool(
    'HardcoreMode',
    'Одна жизнь',
    'players',
    false,
    'Смерть окончательна; сложность принудительно повышается до «Апокалипсис».',
  ),
  bool('AllowLocalOnlyMods', 'Локальные косметические моды', 'other', true),
  bool(
    'LootRespawnEnabled',
    'Возрождение ресурсов',
    'resources',
    false,
    'Ресурсы появляются повторно, кроме мебели. Возможны пересечения объектов.',
  ),
  bool('PowerSocketsOffAtNight', 'Отключать питание ночью', 'world', true),
  select('DayNightCycleState', 'Цикл дня и ночи', 'world', 0, [
    'Обычный',
    'Всегда день',
    'Всегда ночь',
  ]),
  num('DayNightCycleSpeedMultiplier', 'Скорость времени', 'world', 1, 0.1, 3),
  select(
    'WeatherFrequency',
    'Частота погодных явлений',
    'world',
    3,
    ['Никогда', 'Редко', 'Обычно', 'Часто', 'Ежедневно'],
    1,
  ),
  num('SinkRefillRate', 'Наполнение раковин', 'resources', 1, 0, 10),
  num('FoodSpoilSpeedMultiplier', 'Скорость порчи еды', 'survival', 1, 0, 2),
  num('RefrigerationEffectivenessMultiplier', 'Эффективность охлаждения', 'survival', 1, 0, 2),
  bool('StorageByTag', 'Ограничения типов предметов в хранилищах', 'building', true),
  num(
    'StructuralSupportLimit',
    'Лимит опоры конструкций',
    'building',
    5,
    undefined,
    undefined,
    '0 отключает ограничение. Официальный диапазон не указан.',
  ),
  select('BridgeSupports', 'Опоры мостов', 'building', 2, ['Без опор', '1', '2']),
  bool('HomeWorlds', 'Домашние миры', 'world', true),
  bool('InvisibleRadiation', 'Невидимая радиация', 'survival', false),
  bool('TaintedSinkWater', 'Загрязнённая вода в раковинах', 'survival', false),
  bool('RadiationDealsDamage', 'Урон от радиации', 'survival', false),
  num('EnemySpawnRate', 'Частота появления противников', 'enemies', 1, 0.5, 3),
  num('EnemyHealthMultiplier', 'Здоровье противников', 'enemies', 1, 0.75, 3),
  num('EnemyPlayerDamageMultiplier', 'Урон противников по игрокам', 'enemies', 1, 0.25, 3),
  num('EnemyDeployableDamageMultiplier', 'Урон противников по постройкам', 'enemies', 1, 0, 5),
  num('DetectionSpeedMultiplier', 'Скорость обнаружения игроков', 'enemies', 1, 0.1, 3),
  select('EnemyAccuracy', 'Точность противников', 'enemies', 2, [
    'Очень низкая',
    'Низкая',
    'Обычная',
    'Высокая',
    'Точная',
  ]),
  bool('ApocalypticAbilities', 'Апокалиптические способности врагов', 'enemies', false),
  bool('MaximizeEnemySpawns', 'Все точки появления противников', 'enemies', false),
  num('DamageToAlliesMultiplier', 'Урон по союзникам', 'players', 0.5, 0, 3),
  num('HungerSpeedMultiplier', 'Скорость голода', 'survival', 1, 0, 2),
  num('ThirstSpeedMultiplier', 'Скорость жажды', 'survival', 1, 0, 2),
  num('FatigueSpeedMultiplier', 'Скорость усталости', 'survival', 1, 0, 2),
  num('ContinenceSpeedMultiplier', 'Потребность в туалете', 'survival', 1, 0, 2),
  num('BonusPerkPoints', 'Дополнительные очки навыков', 'players', 0),
  num('PlayerXPGainMultiplier', 'Получение опыта', 'players', 1, 0, 3),
  num('ItemStackSizeMultiplier', 'Размер стопки предметов', 'resources', 1, 1, 30),
  num('ItemWeightMultiplier', 'Вес предметов', 'players', 1, 0, 5),
  num('ItemDurabilityMultiplier', 'Прочность предметов', 'resources', 1, 0.1, 10),
  num('DurabilityLossOnDeathMultiplier', 'Потеря прочности при смерти', 'players', 0.1, 0, 1),
  bool('ShowDeathMessages', 'Сообщения о смерти', 'players', true),
  bool('AllowRecipeSharing', 'Обмен рецептами', 'players', true),
  bool('AllowPagers', 'Пейджеры', 'players', true),
  bool('AllowTransmog', 'Изменение внешнего вида брони', 'players', true),
  bool('DisableResearchMinigame', 'Отключить исследовательские мини-игры', 'players', false),
  select('DeathPenalties', 'Предметы после смерти', 'players', 1, [
    'Сохранить всё',
    'Экипировка и быстрые слоты',
    'Только быстрые слоты',
    'Только экипировка',
    'Потерять всё',
    'Уничтожить всё',
  ]),
  select('FirstTimeStartingWeapon', 'Стартовое оружие', 'players', 0, [
    'Нет',
    'Заточка',
    'Ножка стола',
    'Кухонный нож',
    'Дубинка',
    'Труба',
    'Случайное',
  ]),
  bool('HostAccessPlayerCorpses', 'Доступ хоста к сумкам погибших', 'players', true),
  bool('AllowCharacterReset', 'Сброс персонажа', 'players', true),
  num('BaseInventorySize', 'Базовый размер инвентаря', 'players', 12),
  bool('PlayerFurnitureDestruction', 'Уничтожение мебели игроков', 'building', false),
  bool('AllowIronMode', 'Профессия Iron Mode', 'players', true, 'Требуется режим одной жизни.'),
]

function matchesOption(option: SandboxOption, value: number): boolean {
  if (option.options) return option.options.some((entry) => entry.value === value)

  return true
}

function withinRange(option: SandboxOption, value: number): boolean {
  if (option.min !== undefined && value < option.min) return false
  if (option.max !== undefined && value > option.max) return false

  return matchesOption(option, value)
}

function validateValue(option: SandboxOption, value: unknown): number | boolean {
  if (option.type === 'boolean') {
    if (typeof value !== 'boolean') throw new Error(`${option.key}: ожидается boolean`)

    return value
  }

  if (typeof value !== 'number' || !Number.isFinite(value) || !withinRange(option, value)) {
    throw new Error(`Недопустимое значение ${option.key}`)
  }

  return value
}

export function validateSandbox(values: Record<string, unknown>): Record<string, number | boolean> {
  const result: Record<string, number | boolean> = {}

  for (const [key, value] of Object.entries(values)) {
    const option = sandboxOptions.find((entry) => entry.key === key)

    if (!option) throw new Error(`Неизвестный параметр: ${key}`)
    result[key] = validateValue(option, value)
  }

  return result
}
