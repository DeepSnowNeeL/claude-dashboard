// Tickets, whatever the tool (GitLab, GitHub, Jira, Linear…): a free key and a link. Pure, shared by the page and
// the engine.

/** Ticket read in a branch name: a key (`PROJ-41`), otherwise a number of 3 digits or more (`2691-export`). */
export const branchTicket = b => String(b || '').match(/\b[A-Z][A-Z0-9]+-\d+\b/)?.[0] || String(b || '').match(/(?:^|\/)(\d{3,})(?=[-_]|$)/)?.[1] || '';

/** A ticket as typed (`#48`, ` PROJ-41 `) without its decoration. */
export const ticketKey = ticket => String(ticket ?? '').trim().replace(/^#/, '');

/**
 * Link of a ticket from the template of its project: `{n}` is replaced by the digits of the ticket, `{key}` by the
 * whole key. Null when the template needs what the ticket does not have.
 */
export function ticketUrlFrom(template, ticket) {
  const key = ticketKey(ticket), n = key.replace(/\D/g, '');
  if (!template || !key || (template.includes('{n}') && !n)) return null;
  return template.replaceAll('{n}', n).replaceAll('{key}', encodeURIComponent(key));
}
