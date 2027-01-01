#!/usr/bin/env node
import { createInterface } from 'node:readline/promises'
import { stdin as input, stdout as output } from 'node:process'
import { hashPassphrase } from '../server/utils/club/passphrase.ts'

async function main() {
  let passphrase = process.argv[2] ?? ''

  if (!passphrase) {
    if (!input.isTTY) {
      const chunks = []
      for await (const chunk of input) chunks.push(chunk)
      passphrase = Buffer.concat(chunks).toString('utf8').trim()
    } else {
      const rl = createInterface({ input, output })
      try {
        passphrase = (await rl.question('Enter organiser passphrase (min 8 chars): ')).trim()
      } finally {
        rl.close()
      }
    }
  }

  if (!passphrase || passphrase.length < 8) {
    console.error('Error: Passphrase must be at least 8 characters long.')
    process.exit(1)
  }

  const hash = await hashPassphrase(passphrase)
  console.log(`\nNUXT_CLUB_ORGANIZER_PASSPHRASE_HASH='${hash}'\n`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
