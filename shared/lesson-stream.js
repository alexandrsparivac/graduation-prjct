// Only extend the playable prefix. A late section must never move an exercise
// that the learner has already answered to another position in the flow.
const groups = [
  ['phrases', ['phrases']],
  ['story', ['dialogue', 'reading']],
  ['practice', ['grammar', 'listening']],
  ['quiz', ['quiz', 'tips']],
];

export function createLessonStream(selection) {
  const order = groups.filter(([, keys]) => !selection || keys.some(k => selection.has(k)));
  const pending = new Map();
  let prefix;
  let index = 0;
  return (section, data) => {
    if (section === 'core') {
      prefix = data;
      return prefix;
    }
    pending.set(section, data);
    const before = index;
    while (prefix && index < order.length && pending.has(order[index][0])) {
      prefix = { ...prefix, ...pending.get(order[index][0]) };
      index++;
    }
    return index > before ? prefix : null;
  };
}
