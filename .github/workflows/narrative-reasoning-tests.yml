name: Narrative Reasoning Tests

on:
  push:
    branches:
      - ai-engine-foundation
    paths:
      - "core/narrative-reasoning.js"
      - "core/engine-contracts.js"
      - "tests/narrative-reasoning.test.js"
      - ".github/workflows/narrative-reasoning-tests.yml"

  pull_request:
    branches:
      - ai-engine-foundation

jobs:
  narrative-reasoning:
    runs-on: ubuntu-latest

    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: 20

      - name: Run narrative reasoning tests
        run: node --test tests/narrative-reasoning.test.js
