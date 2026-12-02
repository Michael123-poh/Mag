import { config } from './config.js'
import { pool } from './db.js'
import { demarrerLecture, arreterLecture } from './machines/poller.js'

if (!config.machines.enabled) throw new Error('MACHINES_POLL doit être on pour lancer le lecteur')
if (!config.machines.readerOnly || !config.machines.readerMachineId) {
  throw new Error('Configurez MACHINES_READER_ONLY=on et MACHINES_READER_MACHINE_ID avec l’identifiant de la machine')
}

try {
  await pool.query('SELECT 1')
} catch (err) {
  console.error('Connexion MySQL impossible : vérifiez DB_HOST, les accès distants et le pare-feu/IP autorisée.', err.message)
  process.exit(1)
}

console.log(`Lecteur GAIA local démarré pour la machine ${config.machines.readerMachineId}`)
demarrerLecture()

let stopping = false
async function shutdown() {
  if (stopping) return
  stopping = true
  arreterLecture()
  await pool.end()
  process.exit(0)
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
