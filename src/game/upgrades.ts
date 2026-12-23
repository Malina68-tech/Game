import type { Player, UpgradeDefinition, UpgradeId } from './types';

export const UPGRADE_POOL: UpgradeDefinition[] = [
  {
    id: 'multishot',
    name: 'Веерный фитиль',
    description: '+1 осколок света в залпе',
    accent: '#f0b148',
    maxRank: 4,
  },
  {
    id: 'pierce',
    name: 'Цепная искра',
    description: 'Заряды пробивают ещё 1 цель',
    accent: '#ffd37a',
    maxRank: 4,
  },
  {
    id: 'firerate',
    name: 'Ртутное масло',
    description: 'Скорострельность +24% и урон +4',
    accent: '#e08b3e',
    maxRank: 5,
  },
  {
    id: 'dash',
    name: 'Кованый рывок',
    description: 'Откат рывка −28% и жаркий след',
    accent: '#d9693d',
    maxRank: 3,
  },
  {
    id: 'vitality',
    name: 'Медная броня',
    description: '+1 макс. здоровье и исцеление',
    accent: '#6da672',
    maxRank: 4,
  },
  {
    id: 'nova',
    name: 'Солнечная волна',
    description: 'Радиус и сила сверхновой +35%',
    accent: '#f59e0b',
    maxRank: 4,
  },
  {
    id: 'magnet',
    name: 'Янтарный магнит',
    description: 'Радиус сбора искр +65% и +20% опыта',
    accent: '#4ea8a6',
    maxRank: 3,
  },
  {
    id: 'ricochet',
    name: 'Зеркальный отскок',
    description: 'Заряды рикошетят от стен и колонн',
    accent: '#d7a25a',
    maxRank: 3,
  },
];

export function rollUpgrades(
  acquired: Partial<Record<UpgradeId, number>>,
  count = 3
): Array<{ upgrade: UpgradeDefinition; nextRank: number }> {
  const available = UPGRADE_POOL.filter((item) => (acquired[item.id] ?? 0) < item.maxRank);
  const pool = [...available];
  const picked: Array<{ upgrade: UpgradeDefinition; nextRank: number }> = [];

  while (picked.length < count && pool.length > 0) {
    const idx = Math.floor(Math.random() * pool.length);
    const [upgrade] = pool.splice(idx, 1);
    picked.push({
      upgrade,
      nextRank: (acquired[upgrade.id] ?? 0) + 1,
    });
  }

  return picked;
}

export function applyUpgrade(player: Player, id: UpgradeId): void {
  switch (id) {
    case 'multishot':
      player.boltCount += 1;
      break;
    case 'pierce':
      player.pierceCount += 1;
      break;
    case 'firerate':
      player.fireRateMultiplier *= 1.24;
      player.damage += 4;
      break;
    case 'dash':
      player.dashCooldownMultiplier *= 0.72;
      break;
    case 'vitality':
      player.maxHp += 1;
      player.hp = Math.min(player.maxHp, player.hp + 2);
      break;
    case 'nova':
      player.novaPowerMultiplier *= 1.35;
      break;
    case 'magnet':
      player.pickupRadius *= 1.65;
      break;
    case 'ricochet':
      player.ricochetCount += 1;
      break;
  }
}
