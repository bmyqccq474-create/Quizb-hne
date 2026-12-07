// Each action updates its snapshot, audit rows and request receipt in one D1 batch.
export function statements(db, room, s, info, events) {

  const result = [], groups = new Map();

  for (const e of events) {
    if (!groups.has(e.kind)) groups.set(e.kind, []);
    groups.get(e.kind).push(e);
  }

  function bulk(kind, sql, format) {

    const rows = groups.get(kind);
    if (!rows?.length) return;

    result.push(db.prepare(sql).bind(JSON.stringify(rows.map(format))));

  }

  const values = (table, columns, count, tail = "") => "INSERT INTO " + table + "(" + columns + ") SELECT " + Array.from({ length: count }, (_, i) => "json_extract(value,'$[" + i + "]')").join(",") + " FROM json_each(?) WHERE 1 " + tail;

  bulk("team", values("teams", "id,room,name,color,emoji", 5, "ON CONFLICT(id) DO UPDATE SET name=excluded.name,color=excluded.color,emoji=excluded.emoji"), ({ a }) => [a.id, room, a.name, a.color, a.emoji]);

  bulk("player", values("players", "id,room,name,spectator", 4, "ON CONFLICT(id) DO UPDATE SET spectator=excluded.spectator"), ({ p }) => [p.id, room, p.name, +p.spectator]);

  const members = (groups.get("player") || []).filter(e => e.p.team);

  groups.set("members", members);

  bulk("members", values("team_members", "player_id,team_id", 2, "ON CONFLICT(player_id) DO UPDATE SET team_id=excluded.team_id"), ({ p }) => [p.id, p.team]);

  bulk("answer", values("answers", "run,round,actor,player_id,choice,answered_at", 6), e => [s.run, s.index, e.actor, e.by, e.choice, e.at]);

  bulk("score", values("score_events", "id,run,round,actor,delta,reason,admin,at", 8), e => [crypto.randomUUID(), s.run, s.index, e.actor, e.delta, e.reason, "host", e.at]);

  bulk("joker", values("joker_events", "id,run,round,actor,type,action,at", 7), e => [crypto.randomUUID(), s.run, s.index, e.actor, e.type, e.action, e.at]);

  groups.set("balances", [...(groups.get("stock") || []), ...(groups.get("joker") || [])]);

  bulk("balances", values("jokers", "run,actor,type,status", 4, "ON CONFLICT(run,actor,type) DO UPDATE SET status=excluded.status"), e => [s.run, e.actor, e.type, e.status]);

  for (const e of groups.get("result") || []) {
    result.push(db.prepare("INSERT INTO game_results VALUES(?,?,?,?,?,?)")
      .bind(s.run, room, info.title, e.at, JSON.stringify(e.rows), JSON.stringify(info.deck)));
  }

  result.push(db.prepare("UPDATE game_state SET data=? WHERE room=?").bind(JSON.stringify(s), room));

  return result;
}
