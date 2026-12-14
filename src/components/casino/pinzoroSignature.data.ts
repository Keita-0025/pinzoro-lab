interface SignatureStrokePath {
  readonly kind: "stroke";
  readonly svg: string;
  readonly width: number;
}

interface SignatureFillPath {
  readonly kind: "fill";
  readonly svg: string;
}

export type SignaturePathCommand = SignatureStrokePath | SignatureFillPath;

export const PINZORO_SIGNATURE_COMMANDS: readonly SignaturePathCommand[] = [
  {
    kind: "stroke",
    svg: "M3 46 C-10 38 16 11 52 10 C97 9 71 50 37 48 C20 47 44 29 57 29",
    width: 1.6,
  },
  {
    kind: "fill",
    svg: "M53 17 C38 26 11 68 12 76 Q15 79 23 74 C22 66 45 29 56 20Q59 15 53 17",
  },
  {
    kind: "stroke",
    svg: "M18 73 C29 61 44 62 61 43 M60 44 Q41 77 69 53 L81 41",
    width: 1.6,
  },
  {
    kind: "fill",
    svg: "M59 42 C39 66 49 76 64 58 Q50 71 65 42Z",
  },
  {
    kind: "fill",
    svg: "M69 34 C62 35 63 41 68 39 C73 37 74 32 69 34",
  },
  {
    kind: "stroke",
    svg: "M78 42 L65 63 C82 44 96 35 89 47 C74 71 91 64 105 46",
    width: 1.6,
  },
  {
    kind: "fill",
    svg: "M76 42L82 41L68 64L63 64Z M89 41 C99 41 84 57 85 61 Q88 63 91 60 C79 70 76 62 86 48Q90 42 85 44Z",
  },
  {
    kind: "stroke",
    svg: "M98 48 Q108 39 115 43 L124 41 C114 50 110 55 97 62 C111 53 132 65 116 78 C106 88 92 83 111 73 Q130 62 140 47",
    width: 1.6,
  },
  {
    kind: "fill",
    svg: "M121 41L126 41L103 60L98 61Z M103 59C129 52 131 69 113 80C126 65 118 58 103 61Z",
  },
  {
    kind: "stroke",
    svg: "M145 44 C134 35 116 68 133 63 C147 59 152 38 142 46 C138 52 151 58 165 41 Q157 47 172 46",
    width: 1.6,
  },
  {
    kind: "fill",
    svg: "M145 42 C131 36 115 67 134 63 C124 63 140 41 145 42",
  },
  {
    kind: "stroke",
    svg: "M161 44 C158 51 151 59 150 64 C158 52 166 49 174 46 C157 70 178 63 189 47",
    width: 1.6,
  },
  {
    kind: "fill",
    svg: "M162 42 L158 44 L146 64 L152 63 L165 43Z",
  },
  {
    kind: "stroke",
    svg: "M194 44 C184 35 164 69 182 63 C195 59 201 39 190 46 C186 53 203 58 220 36",
    width: 1.6,
  },
  {
    kind: "fill",
    svg: "M194 42 C181 36 164 67 183 63 C174 62 188 42 194 42",
  },
  {
    kind: "stroke",
    svg: "M204 48 C226 42 259 10 243 12 C225 14 225 58 196 67 C182 71 189 55 211 64 C237 78 250 71 257 63",
    width: 1.6,
  },
  {
    kind: "fill",
    svg: "M244 11 C219 6 221 55 196 67 C222 61 228 12 244 11 M192 63 C208 56 239 84 257 63 C237 79 216 51 192 63",
  },
  {
    kind: "stroke",
    svg: "M263 45 C255 32 230 68 245 63 Q254 59 266 43 C246 73 264 66 279 45",
    width: 1.6,
  },
  {
    kind: "fill",
    svg: "M262 43 C252 34 229 63 244 64 C238 63 253 39 262 43 M263 42L268 42Q248 72 269 57Q247 76 255 55Z",
  },
  {
    kind: "stroke",
    svg: "M272 56 C287 44 313 12 302 15 C291 18 262 61 271 63 C284 67 299 37 285 44 C276 52 295 58 311 42",
    width: 1.6,
  },
  {
    kind: "fill",
    svg: "M302 14 C289 16 253 65 274 64 C265 64 297 16 302 14",
  },
  {
    kind: "stroke",
    svg: "M43 85 C124 72 235 73 288 84 C252 79 182 82 153 87",
    width: 1.1,
  },
];

export const CHIP_SPADE_SVG_PATH =
  "M0 -20C-3 -13 -18 -5 -18 3 A9 9 0 0 0 -2 9 Q-2 16 -9 20 H9 Q2 16 2 9 A9 9 0 0 0 18 3 C18 -5 3 -13 0 -20";
