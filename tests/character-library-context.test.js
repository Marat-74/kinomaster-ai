
name: Character Library Context Tests

on:
  push:
    branches:
      - ai-engine-foundation
    paths:
      - "core/character-library-context.js"
      - "core/engine-contracts.js"
      - "tests/character-library-context.test.js"
      - ".github/workflows/character-library-context-tests.yml"
  workflow_dispatch:

jobs:
  test-character-library-context:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: 20

      - name: Run character library context tests
        run: node --test tests/character-library-context.test.js


  
