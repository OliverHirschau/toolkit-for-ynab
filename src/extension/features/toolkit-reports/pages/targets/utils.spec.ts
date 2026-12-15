import {
  buildTargetsReport,
  describeCadence,
  describeTarget,
  milliunitsToDecimalString,
  TargetCategoryInput,
  toCsv,
} from './utils';

function category(overrides: Partial<TargetCategoryInput> = {}): TargetCategoryInput {
  return {
    id: 'cat-1',
    name: 'Rent',
    groupId: 'group-1',
    groupName: 'Bills',
    goalType: 'NEED',
    goalTargetAmount: 1000000,
    goalTargetDate: null,
    goalCadence: 1,
    goalCadenceFrequency: 1,
    isGoalSnoozed: false,
    isGoalValidForMonth: true,
    assigned: 600000,
    activity: -200000,
    available: 400000,
    neededThisMonth: 1000000,
    underfunded: 400000,
    percentComplete: 60,
    ...overrides,
  };
}

describe('describeCadence', () => {
  it('returns null when the target does not repeat', () => {
    expect(describeCadence(null, null)).toBeNull();
    expect(describeCadence(0, null)).toBeNull();
  });

  it('describes monthly, weekly and yearly cadences with their frequency', () => {
    expect(describeCadence(1, 1)).toBe('Monthly');
    expect(describeCadence(1, 3)).toBe('Every 3 months');
    expect(describeCadence(2, 1)).toBe('Weekly');
    expect(describeCadence(2, 2)).toBe('Every 2 weeks');
    expect(describeCadence(13, 1)).toBe('Yearly');
    expect(describeCadence(13, null)).toBe('Yearly');
  });

  it('describes the fixed "every N months" cadences, ignoring frequency', () => {
    expect(describeCadence(3, 5)).toBe('Every 2 months');
    expect(describeCadence(12, null)).toBe('Every 11 months');
    expect(describeCadence(14, 1)).toBe('Every 2 years');
  });

  it('returns null for unknown cadences', () => {
    expect(describeCadence(99, 1)).toBeNull();
  });
});

describe('describeTarget', () => {
  it('is empty without a target', () => {
    expect(describeTarget(null, null, null)).toBe('');
  });

  it('combines the type label and cadence', () => {
    expect(describeTarget('NEED', 13, 1)).toBe('Needed For Spending · Yearly');
    expect(describeTarget('TB', null, null)).toBe('Savings Balance');
  });

  it('falls back to the raw code for an unknown type', () => {
    expect(describeTarget('NEW', 0, null)).toBe('NEW');
  });
});

describe('buildTargetsReport', () => {
  const categories = [
    category(),
    category({ id: 'cat-2', name: 'Phone', goalType: null, neededThisMonth: 0, underfunded: 0 }),
    category({
      id: 'cat-3',
      name: 'Holiday',
      groupId: 'group-2',
      groupName: 'Savings',
      goalType: 'TBD',
      goalTargetDate: '2027-06-01',
      assigned: 100000,
      activity: 0,
      available: 500000,
      neededThisMonth: 250000,
      underfunded: 150000,
    }),
  ];

  it('groups categories in the given order and totals each group', () => {
    const report = buildTargetsReport(categories, { showCategoriesWithoutTarget: true });

    expect(report.groups.map((g) => g.name)).toEqual(['Bills', 'Savings']);
    expect(report.groups[0].rows.map((r) => r.name)).toEqual(['Rent', 'Phone']);
    expect(report.groups[0].totals).toEqual({
      assigned: 1200000,
      activity: -400000,
      available: 800000,
      neededThisMonth: 1000000,
      underfunded: 400000,
    });
    expect(report.totals.underfunded).toBe(550000);
    expect(report.categoriesWithTarget).toBe(2);
    expect(report.categoriesWithoutTarget).toBe(1);
  });

  it('can leave out categories without a target but still counts them', () => {
    const report = buildTargetsReport(categories, { showCategoriesWithoutTarget: false });

    expect(report.groups[0].rows.map((r) => r.name)).toEqual(['Rent']);
    expect(report.totals.assigned).toBe(700000);
    expect(report.categoriesWithoutTarget).toBe(1);
  });

  it('skips categories excluded by the category filter', () => {
    const report = buildTargetsReport(categories, {
      showCategoriesWithoutTarget: true,
      excludedCategoryIds: new Set(['cat-3']),
    });

    expect(report.groups.map((g) => g.name)).toEqual(['Bills']);
    expect(report.categoriesWithTarget).toBe(1);
  });

  it('asks for nothing this month when the target has not started yet', () => {
    const report = buildTargetsReport([category({ isGoalValidForMonth: false })], {
      showCategoriesWithoutTarget: true,
    });

    const [row] = report.groups[0].rows;
    expect(row.neededThisMonth).toBe(0);
    expect(row.underfunded).toBe(0);
    expect(row.goalTargetAmount).toBe(1000000);
  });

  it('marks rows with and without targets and hides progress for the latter', () => {
    const report = buildTargetsReport(categories, { showCategoriesWithoutTarget: true });
    const [rent, phone] = report.groups[0].rows;

    expect(rent.hasTarget).toBe(true);
    expect(rent.targetLabel).toBe('Needed For Spending · Monthly');
    expect(phone.hasTarget).toBe(false);
    expect(phone.percentComplete).toBeNull();
  });
});

describe('milliunitsToDecimalString', () => {
  it('converts milliunits without floating point noise', () => {
    expect(milliunitsToDecimalString(0)).toBe('0');
    expect(milliunitsToDecimalString(123450)).toBe('123.45');
    expect(milliunitsToDecimalString(300)).toBe('0.3');
    expect(milliunitsToDecimalString(-1000)).toBe('-1');
    expect(milliunitsToDecimalString(-5)).toBe('-0.005');
  });
});

describe('toCsv', () => {
  it('writes a header and one line per category, quoting where needed', () => {
    const report = buildTargetsReport(
      [
        category({ name: 'Rent, "flat"', isGoalSnoozed: true }),
        category({ id: 'cat-2', name: 'Phone', goalType: null }),
      ],
      { showCategoriesWithoutTarget: true },
    );

    const lines = toCsv(report).split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toBe(
      'Category Group,Category,Target Type,Target Amount,Target Date,Assigned,Activity,Available,Needed This Month,Underfunded,Percent Complete,Snoozed',
    );
    expect(lines[1]).toBe(
      'Bills,"Rent, ""flat""",Needed For Spending · Monthly,1000,,600,-200,400,1000,400,60,Yes',
    );
    expect(lines[2]).toBe('Bills,Phone,,,,600,-200,400,0,0,,');
  });
});
