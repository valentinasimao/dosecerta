/*
 * Encrypted native storage switch (docs/CRIPTOGRAFIA.md).
 *
 *  'desligada' — default. Nothing changes; the option isn't shown.
 *  'teste'     — developer builds only: "Seus dados" shows an experimental switch to migrate this
 *                phone's data to encrypted storage. Use with FICTIONAL data until the device tests
 *                in docs/TESTE_APARELHO.md (section "Criptografia") pass.
 *
 * Never ship 'teste' to real users. Turning it on for everyone is a separate, reviewed change.
 */
export const CRIPTOGRAFIA_NATIVA: 'desligada' | 'teste' = 'desligada'
