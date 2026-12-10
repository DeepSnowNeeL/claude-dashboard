// driver texts (fr).
export default {
  // Added to the instructions of a session when the activity reports are on (driver/index.mjs)
  reportInstruction: "## Rapport d'activité\n\nLe développeur consulte un rapport d'activité (jour, semaine, sprint) qui regroupe toutes ses sessions par ticket. Quand quelque chose de notable a bougé (cause trouvée, étape livrée, MR créée ou fusionnée, travail bloqué par quelque chose), passe à `update_board` le champ `highlight` : **une seule phrase courte** (120 caractères au plus, sans nom de session ni numéro de ticket) qui dit où en est le sujet, lisible par quelqu'un qui n'a pas suivi la session. Joins-le à un appel `update_board` que tu fais déjà, pas à chaque tour : seulement quand l'état du sujet a changé. Renseigne aussi `ticket` (et `ticketUrl` si tu la connais) dès que la session porte sur un ticket.",
  feed: {
    reviewGuideAsked: '✨ guide de relecture demandé à Claude (onglet Relecture)',
    schemaNotRendered: '⚠ schéma « {key} » du panneau non rendu, renvoyé à Claude pour correction',
    runningInBackground: 'Cette conversation tourne déjà dans un autre Claude Code, en arrière-plan ({id}).',
    sessionStopped: 'La session Claude s\'est arrêtée : ton prochain message la relance.',
    compacted: p => `🗜 Contexte compacté${p.auto ? ' automatiquement' : ''}${p.k ? ` (${p.k}k tokens avant)` : ''} : Claude repart d'un résumé de la conversation.`,
    cleared: 'Conversation effacée : Claude repart de zéro, panneau Suivi et en-tête compris',
    planExhausted: p => `Forfait${p.window ? ` ${p.window}` : ''} épuisé : Claude et ses sous-agents sont arrêtés${p.reset ? ` jusqu'à ${p.reset}` : ''}.`,
    planWarning: p => `Forfait${p.window ? ` ${p.window}` : ''}${p.pct != null ? ` utilisé à ${p.pct} %` : ' bientôt atteint'}${p.reset ? `, remis à zéro ${p.reset}` : ''}.`,
    apiError: 'erreur de l\'API',
    doneSubagent: 'le sous-agent « {name} »',
    doneCommand: 'la commande « {name} »',
    doneInBackground: '🔔 terminé en arrière-plan : {names}, Claude reprend',
    messageToSubagent: '✉ message transmis au sous-agent « {name} »',
  },
  errors: {
    unknownSubagent: 'sous-agent inconnu, ou sans identifiant pour lui écrire',
    workflowAgent: 'un agent de workflow ne peut pas recevoir de message',
    unknownModel: 'modèle inconnu : {model}',
  },
  planWindow: {
    five_hour: '5 h',
    seven_day: 'de la semaine',
    seven_day_opus: 'Opus de la semaine',
    seven_day_sonnet: 'Sonnet de la semaine',
    overage: 'des crédits supplémentaires',
  },
  plan: {
    at: ' à ', // between the day and the hour of a reset date
  },
  usage: {
    session: 'Session (5 h)',
    week: 'Semaine',
    weekModel: 'Semaine · {model}',
  },
};
