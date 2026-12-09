import { describe, expect, it } from 'vitest';
import {
  calendarFor,
  monthLabel,
  nextSowingMonth,
  seasonPhase,
  type CropSeason,
} from '../src/lib/cropCalendar.js';

const rizPluvial: CropSeason = {
  id: 'pluviale',
  label: 'Riz pluvial',
  sowingMonths: [11, 12],
  harvestMonths: [4, 5],
  cycleDays: [150, 180],
};

const pommeDeTerreContreSaison: CropSeason = {
  id: 'contre-saison',
  label: 'Pomme de terre de contre-saison',
  sowingMonths: [10, 11],
  harvestMonths: [1, 2],
  cycleDays: [90, 100],
};

describe('libellés de mois', () => {
  it('trie et joint les mois', () => {
    expect(monthLabel([12, 11])).toBe('nov. et déc.');
    expect(monthLabel([1])).toBe('janv.');
    expect(monthLabel([])).toBe('—');
  });
});

describe('phase de saison', () => {
  it('lit le cycle dans l’ordre semis → croissance → récolte', () => {
    expect(seasonPhase(rizPluvial, 11)).toBe('semis');
    expect(seasonPhase(rizPluvial, 12)).toBe('semis');
    expect(seasonPhase(rizPluvial, 1)).toBe('croissance');
    expect(seasonPhase(rizPluvial, 4)).toBe('recolte');
    expect(seasonPhase(rizPluvial, 7)).toBe('hors-saison');
  });

  it('franchit correctement le changement d’année', () => {
    expect(seasonPhase(pommeDeTerreContreSaison, 10)).toBe('semis');
    expect(seasonPhase(pommeDeTerreContreSaison, 12)).toBe('croissance');
    expect(seasonPhase(pommeDeTerreContreSaison, 2)).toBe('recolte');
    expect(seasonPhase(pommeDeTerreContreSaison, 3)).toBe('hors-saison');
  });
});

describe('prochain semis', () => {
  it('retourne le mois courant s’il est semé', () => {
    expect(nextSowingMonth(rizPluvial, 11)).toBe(11);
  });

  it('projette sur l’année suivante hors saison', () => {
    expect(nextSowingMonth(rizPluvial, 6)).toBe(11);
    expect(nextSowingMonth(pommeDeTerreContreSaison, 3)).toBe(10);
  });
});

describe('calendriers par culture', () => {
  it('fournit plusieurs saisons pour le riz', () => {
    const calendar = calendarFor('riz');
    expect(calendar?.seasons).toHaveLength(2);
  });

  it('renvoie null pour une culture sans calendrier de référence', () => {
    expect(calendarFor('vigne')).toBeNull();
  });
});
