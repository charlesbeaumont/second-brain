import type { BasedInfra } from '@based'

// Optional: declares this env's machines. Omit it and Based uses a sensible
// default (one server: functions hub + your dbs). Sizing (cpus/ram → Graviton),
// regions, env commands: .agents/skills/based-infra/SKILL.md
export default ((env, schema) => ({
  // one machine: public functions hub + registry + every db (schema dbs plus
  // the internal/events system dbs)
  server: {
    cpus: env === 'main' ? 4 : 2,
    ram: env === 'main' ? '4gb' : '2gb',
    db: [...Object.keys(schema), 'internal', 'events'],
    registry: true,
    public: true,
  },
})) satisfies BasedInfra
