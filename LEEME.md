# line-sim en español

Simulador de cuatro fábricas **ficticias**, del muelle de entrada a la expedición: farmacéutica, automoción, alimentación y detergentes. Un archivo JSON describe cada planta; el simulador genera la planta animada en 2D y 3D, un registro de eventos, KPIs y unas 50 páginas de análisis. No hay que instalar nada: solo Python 3.9 o posterior y un navegador.

Todos los datos son inventados y los números de los ejemplos son ilustrativos. Los eventos «tipo SAP» son simulados, no una integración real.

## Empezar

Desde la carpeta del repositorio:

    python3 -m plantsim examples/pharma_flow.json                         # resumen en pantalla
    python3 -m plantsim examples/automotive.json --view3d plant3d.html    # planta en 3D (en español)
    python3 -m plantsim examples/home_care.json --levers-view mejoras.html # qué mejorar primero
    python3 -m plantsim examples/pharma_flow.json --view plant.html       # planta en 2D
    python3 -m plantsim.demo demo_out                                     # todas las páginas, con índice

Los archivos se abren con doble clic, sin conexión. `python3 -m plantsim --help` enumera todas las opciones.

Para tener las cuatro en la misma página, con botones para cambiar de una a otra:

    python3 -m plantsim examples/pharma_flow.json --view3d plant3d.html --view3d-with examples/automotive.json,examples/food.json,examples/home_care.json

## Las cuatro fábricas

| Archivo | Qué fabrica | Qué enseña |
|---|---|---|
| `pharma_flow.json` | Comprimidos | Los lotes esperan a que abran QC y QA. Abiertos a todas horas, el plazo baja un tercio. |
| `automotive.json` | Piezas estructurales | Una sola prensa y sus cambios de troquel. Agrupar la misma pieza en las colas ayuda casi tanto como otra prensa. |
| `food.json` | Yogur | Tres tanques de fermentación marcan el ritmo. Un tanque más ayuda más que otra llenadora. |
| `home_care.json` | Detergentes líquidos | Los mezcladores esperan a las líneas de llenado. Cambiar de producto más rápido ayuda; otro mezclador, apenas. |

Son procesos genéricos con nombres y números inventados. No representan a ninguna empresa.

## Para qué sirve

- **Saber qué mejorar primero**: prueba cada mejora por separado con varias réplicas y las ordena, con `--levers-view` o con el botón de la página 3D.
- **Comparar dos escenarios** con intervalos de confianza, para saber si la mejora es real o azar: `--whatif` y `--whatif-view`.
- **Encontrar el cuello de botella** y ver cómo se mueve: `--bottleneck-view`, `--pareto-view`, `--oee-view`.
- **Decidir reglas**: orden de las colas, límite de lotes en planta (CONWIP), frecuencia de mantenimiento preventivo.
- **Estudiar fallos** (FME-001 a FME-030): cuánto cuestan y qué evita cada control.

## Cambiar la planta

Copia la que más se parezca y edita las etapas (`stages`): `servers` son las máquinas, `hours` las horas por lote, `changeover` el cambio de producto y `breakdown_p` la probabilidad de avería por lote. Si escribes mal un nombre, el programa te avisa.

## Más información (en inglés)

- [README](README.md): visión general y organización del código.
- [Detalle de cada función](docs/DETAILS.md): método, fuente y qué no se modela.
- [Una línea por página](docs/OVERVIEW.md) y [galería](docs/GALLERY.md).
