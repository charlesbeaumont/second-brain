// The env this project targets. `based dev` runs locally; cloud commands
// (deploy, log, secrets) use this env. Find your org: `based orgs --list`.
export default {
  cluster: 'baseddb',
  org: 'my-org',
  project: 'second-brain',
  env: 'main',
}
