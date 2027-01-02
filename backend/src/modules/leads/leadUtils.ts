export const isPotentialLead = (attrs: any): boolean => {
  if (!attrs || typeof attrs !== 'object') return false;
  if (attrs.is_potential_lead === true || attrs.potential === true) return true;
  const tags = Array.isArray(attrs.tags) ? attrs.tags : [];
  return tags.some((tag: any) => typeof tag === 'string' && /potencial|potential/i.test(tag));
};
