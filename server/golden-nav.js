/**
 * Instantánea dorada: las tablas de navegación tal y como estaban escritas a
 * mano el 17 dic 2026, antes de que pasaran a derivarse de `src/lienzos.js`.
 *
 * ESTO NO SE DERIVA DE NADA. Son literales copiados de la última versión en la
 * que `navGroups.js` y `simple/routes.js` llevaban las tablas escritas a mano
 * (commit cc547c7, con `verify-lienzos.js` del paso 1 en verde contra ellas).
 *
 * Sin este archivo, `verify-lienzos.js` compararía lo derivado del registro
 * contra lo derivado del registro: una tautología que se queda verde para
 * siempre. Con él, un error en el registro o en las derivaciones cambia lo que
 * produce la app y la prueba lo ve.
 *
 * Cambiar la navegación a propósito (añadir una pestaña, renombrar un enlace)
 * exige actualizar este archivo a mano, y eso es deliberado: que un cambio de
 * navegación se vea en el diff es la mitad del valor.
 *
 * Cambios deliberados desde entonces:
 * - 19 dic 2026 (arquitectura de información, cambios A y D): el menú clásico
 *   pasa de 3 salas a los mismos 6 flujos del diseño nuevo, y se renombran
 *   «Resumen» → «Mi día», «Presupuesto» (pestaña) → «Límites» y «Presupuesto
 *   completo» → «Límites por semana». Ninguna pestaña ni ruta se quitó.
 */

export const NAV_GROUPS_DORADO = [
    {
      "id": "hoy",
      "title": "Hoy",
      "blurb": "Lo que queda, lo que anotas, tu rutina y tus hábitos",
      "links": [
        [
          "/hoy",
          "Hoy",
          "Ho"
        ]
      ],
      "notes": []
    },
    {
      "id": "plan",
      "title": "Presupuesto",
      "blurb": "Límites, el mes, los movimientos y el cheque",
      "links": [
        [
          "/presupuesto",
          "Límites por semana",
          "Pb"
        ],
        [
          "/mes",
          "Mes",
          "Me"
        ],
        [
          "/detalle",
          "Movimientos",
          "Dt"
        ],
        [
          "/cheque",
          "Cheque",
          "Ch"
        ]
      ],
      "notes": [
        "Semana y Día se abren desde Mes."
      ]
    },
    {
      "id": "deudas",
      "title": "Deudas",
      "blurb": "Lo que debes y cómo lo pagas",
      "links": [
        [
          "/deudas",
          "Pasivos",
          "Du"
        ],
        [
          "/simulador",
          "Simulador",
          "Si"
        ]
      ],
      "notes": []
    },
    {
      "id": "metas",
      "title": "Metas",
      "blurb": "Lo que viene y el año completo",
      "links": [
        [
          "/proximos",
          "Próximos",
          "Px"
        ],
        [
          "/anual",
          "Anual",
          "An"
        ],
        [
          "/etapas",
          "Etapas",
          "Et"
        ]
      ],
      "notes": []
    },
    {
      "id": "patrimonio",
      "title": "Patrimonio",
      "blurb": "Lo que tienes y tus ahorros",
      "links": [
        [
          "/cuentas",
          "Cuentas",
          "Cu"
        ],
        [
          "/mapa-financiero",
          "Mapa financiero",
          "Mf"
        ],
        [
          "/balance",
          "Balance",
          "Ba"
        ],
        [
          "/equity",
          "Capital",
          "Eq"
        ],
        [
          "/prop-firms",
          "Fondeo",
          "Pf"
        ],
        [
          "/panorama",
          "Panorama",
          "Rs"
        ]
      ],
      "notes": []
    },
    {
      "id": "herramientas",
      "title": "Herramientas",
      "blurb": "Categorías, ajustes y guía",
      "links": [
        [
          "/categorias",
          "Categorías",
          "Ca"
        ],
        [
          "/ajustes",
          "Ajustes",
          "Aj"
        ],
        [
          "/ayuda",
          "Guía",
          "Ay"
        ]
      ],
      "notes": []
    }
  ];

export const FLOWS_DORADO = [
    {
      "id": "hoy",
      "label": "Hoy",
      "hint": "Lo que queda, lo que anotas, tu rutina y tus hábitos",
      "tabs": [
        {
          "id": "resumen",
          "label": "Mi día",
          "path": "/hoy",
          "classic": "/panorama"
        },
        {
          "id": "anotar",
          "label": "Anotar",
          "path": "/hoy/anotar",
          "classic": "/detalle"
        },
        {
          "id": "cierre",
          "label": "Cierre",
          "path": "/hoy/cierre",
          "classic": "/detalle"
        },
        {
          "id": "rutina",
          "label": "Rutina",
          "path": "/rutina",
          "classic": "/panorama"
        },
        {
          "id": "patrones",
          "label": "Patrones",
          "path": "/hoy/patrones",
          "classic": "/panorama"
        },
        {
          "id": "retos",
          "label": "Retos",
          "path": "/hoy/retos",
          "classic": "/panorama"
        }
      ]
    },
    {
      "id": "plan",
      "label": "Presupuesto",
      "hint": "Varios gastos, pendientes, mes y cheque",
      "tabs": [
        {
          "id": "varios",
          "label": "Varios gastos",
          "path": "/plan",
          "classic": "/mes"
        },
        {
          "id": "pendientes",
          "label": "Pendientes",
          "path": "/plan/pendientes",
          "classic": "/mes"
        },
        {
          "id": "presupuesto",
          "label": "Límites",
          "path": "/plan/presupuesto",
          "classic": "/presupuesto"
        },
        {
          "id": "mes",
          "label": "Mes",
          "path": "/plan/mes",
          "legacy": "/mes"
        },
        {
          "id": "movimientos",
          "label": "Movimientos",
          "path": "/plan/movimientos",
          "legacy": "/detalle"
        },
        {
          "id": "cheque",
          "label": "Cheque",
          "path": "/plan/cheque",
          "legacy": "/cheque"
        }
      ]
    },
    {
      "id": "deudas",
      "label": "Deudas",
      "hint": "Pasivos, pagos fijos y simulador de pagos",
      "tabs": [
        {
          "id": "pasivos",
          "label": "Pasivos",
          "path": "/plan/pasivos",
          "legacy": "/deudas"
        },
        {
          "id": "pagos-fijos",
          "label": "Pagos fijos",
          "path": "/plan/pagos-fijos",
          "classic": "/proximos"
        },
        {
          "id": "simulador",
          "label": "Simulador",
          "path": "/plan/simulador",
          "legacy": "/simulador"
        }
      ]
    },
    {
      "id": "metas",
      "label": "Metas",
      "hint": "Resumen, lo que viene y lo que apartas",
      "tabs": [
        {
          "id": "resumen-metas",
          "label": "Resumen de metas",
          "path": "/metas/resumen",
          "classic": "/etapas"
        },
        {
          "id": "proximos",
          "label": "Próximos",
          "path": "/metas",
          "classic": "/proximos"
        },
        {
          "id": "apartar",
          "label": "Apartar",
          "path": "/metas/apartar",
          "classic": "/proximos"
        },
        {
          "id": "ideas",
          "label": "Ideas sin fecha",
          "path": "/metas/ideas",
          "classic": "/proximos"
        },
        {
          "id": "anual",
          "label": "Anual",
          "path": "/metas/anual",
          "legacy": "/anual"
        },
        {
          "id": "etapas",
          "label": "Etapas",
          "path": "/metas/etapas",
          "legacy": "/etapas"
        }
      ]
    },
    {
      "id": "patrimonio",
      "label": "Patrimonio",
      "hint": "Cuentas, balance, flujo, capital y fondeo",
      "tabs": [
        {
          "id": "cuentas",
          "label": "Cuentas",
          "path": "/patrimonio",
          "legacy": "/cuentas"
        },
        {
          "id": "balance",
          "label": "Balance",
          "path": "/patrimonio/balance",
          "legacy": "/balance"
        },
        {
          "id": "flujo",
          "label": "Flujo",
          "path": "/patrimonio/flujo",
          "classic": "/mes"
        },
        {
          "id": "capital",
          "label": "Capital",
          "path": "/patrimonio/capital",
          "legacy": "/equity"
        },
        {
          "id": "fondeo",
          "label": "Fondeo",
          "path": "/patrimonio/fondeo",
          "legacy": "/prop-firms"
        },
        {
          "id": "panorama",
          "label": "Panorama",
          "path": "/patrimonio/panorama",
          "legacy": "/panorama"
        }
      ]
    },
    {
      "id": "herramientas",
      "label": "Herramientas",
      "hint": "Todas tus herramientas, categorías, reglas, ajustes y guía",
      "tabs": [
        {
          "id": "todas",
          "label": "Todas",
          "path": "/herramientas/todas",
          "classic": "/ajustes"
        },
        {
          "id": "categorias",
          "label": "Categorías",
          "path": "/herramientas/categorias",
          "legacy": "/categorias"
        },
        {
          "id": "reglas",
          "label": "Reglas",
          "path": "/herramientas/reglas",
          "classic": "/categorias"
        },
        {
          "id": "ajustes",
          "label": "Ajustes",
          "path": "/herramientas/ajustes",
          "legacy": "/ajustes"
        },
        {
          "id": "guia",
          "label": "Guía",
          "path": "/herramientas/guia",
          "legacy": "/ayuda"
        }
      ]
    }
  ];

export const FULL_VIEWS_DORADO = [
    {
      "flow": "patrimonio",
      "tab": "cuentas",
      "path": "/patrimonio/mapa-financiero",
      "legacy": "/mapa-financiero",
      "label": "Mapa financiero"
    },
    {
      "flow": "patrimonio",
      "tab": "cuentas",
      "path": "/patrimonio/mapa-bancario",
      "legacy": "/mapa-bancario",
      "label": "Mapa bancario"
    },
    {
      "flow": "plan",
      "tab": "presupuesto",
      "path": "/plan/presupuesto/completo",
      "legacy": "/presupuesto",
      "label": "Límites por semana"
    },
    {
      "flow": "metas",
      "tab": "proximos",
      "path": "/metas/proximos",
      "legacy": "/proximos",
      "label": "Próximos completo"
    },
    {
      "flow": "herramientas",
      "tab": "ajustes",
      "path": "/herramientas/avisos",
      "legacy": "/avisos",
      "label": "Avisos internos"
    }
  ];

export const TOOL_HINTS_DORADO = {
    "panorama": "Todo junto en una pantalla, con paneles que puedes mover",
    "simulador": "Prueba escenarios antes de decidir",
    "etapas": "Plan maestro: estabilidad, emergencia y crecimiento",
    "todas": "Buscar, fijar y ver lo que el panel hace por dentro",
    "categorias": "Mapa de páginas y categorías",
    "reglas": "Ordena un comercio una vez y el banco lo propone solo",
    "ajustes": "Conexiones, respaldo y preferencias",
    "guia": "Cómo usar el panel"
  };

export const IN_MAS_DORADO = [
    "patrimonio",
    "herramientas"
  ];
