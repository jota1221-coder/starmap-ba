// Tipos para `import foto from "x.png"`. Next los suma en next-env.d.ts, pero ese archivo
// se genera al compilar y no está en el repo: sin esto, el chequeo de GitHub falla.
/// <reference types="next/image-types/global" />
