/**
 * A mocked dnd5e 6.0.6 Actor5e damage path for tests: calculateDamage and applyDamage follow the system's own source
 * (module/documents/actor/actor.mjs), minus resistances and thresholds, which these tests do not touch. In particular a
 * damage description of type "healing" is negated INSIDE calculateDamage, and "temphp" adds temporary hit points.
 */
export function mockDamage(actor) {
  const hp = () => actor.system.attributes.hp;
  actor.calculateDamage = (damages, options = {}) => {
    damages = structuredClone(damages.map(d => ({...d, properties: undefined})));
    damages.amount = 0; damages.temp = 0; damages.tempMax = 0;
    const multiplier = options.multiplier ?? 1;
    const treatAs = options.only ?? 'damage';
    const healingTypes = ['healing', 'temphp'], damageTypes = ['slashing', 'piercing', 'fire', 'bludgeoning'];
    for (const d of damages) {
      if ((options.only === 'damage' && healingTypes.includes(d.type)) || (options.only === 'healing' && damageTypes.includes(d.type))) { d.value = 0; continue; }
      let applied = d.value * multiplier;
      if (options.invertHealing !== false && (d.type === 'healing' || (d.type === 'maximum' && treatAs === 'healing'))) applied *= -1;
      d.value = applied;
      if (d.type === 'temphp') damages.temp += d.value;
      else if (d.type === 'maximum') damages.tempMax += d.value;
      else damages.amount += d.value;
    }
    damages.amount = Math.trunc(damages.amount);
    return damages;
  };
  actor.applyDamage = async (damages, options = {}) => {
    const h = hp();
    const calc = actor.calculateDamage(damages, options);
    const {amount, temp} = calc;
    const damage = h.max - h.value;
    const deltaTemp = amount > 0 ? Math.min(h.temp ?? 0, amount) : 0;
    const deltaHP = Math.max(-damage, Math.min(h.value, amount - deltaTemp));
    h.temp = (h.temp ?? 0) - deltaTemp;
    h.value -= deltaHP;
    if (temp > h.temp) h.temp = temp;
    return actor;
  };
  return actor;
}
