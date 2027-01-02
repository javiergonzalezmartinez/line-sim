# line-sim en español

Simulador de cinco fábricas **ficticias**, del muelle de entrada a la expedición: farmacéutica, automoción, alimentación, detergentes y montaje de bicicletas. Un archivo JSON describe cada planta; el simulador genera la planta animada en 2D y 3D, un registro de eventos, KPIs y más de 50 páginas de análisis. Puedes crear tu propia planta en la misma página o sacarla de un histórico de producción. No hay que instalar nada: solo Python 3.9 o posterior y un navegador.

Todos los datos son inventados y los números de los ejemplos son ilustrativos. Los eventos «tipo SAP» son simulados, no una integración real.

## Empezar

Desde la carpeta del repositorio:

    python3 -m plantsim examples/pharma_flow.json                         # resumen en pantalla
    python3 -m plantsim examples/automotive.json --view3d plant3d.html    # planta en 3D (en español)
    python3 -m plantsim examples/home_care.json --levers-view mejoras.html # qué mejorar primero
    python3 -m plantsim examples/automotive.json --report informe.html    # informe ejecutivo para imprimir
    python3 -m plantsim examples/pharma_flow.json --view plant.html       # planta en 2D
    python3 -m plantsim.learn aprender.html                               # curso de 40 lecciones: ves, apuestas, pruebas y entiendes
    python3 -m plantsim.demo demo_out                                     # la web completa: portada con el curso y todas las páginas

Los archivos se abren con doble clic, sin conexión. `python3 -m plantsim --help` enumera todas las opciones.

Para tener las cinco en la misma página, con botones para cambiar de una a otra:

    python3 -m plantsim examples/pharma_flow.json --view3d plant3d.html --view3d-with examples/automotive.json,examples/food.json,examples/home_care.json,examples/assembly.json

## Las cinco fábricas

| Archivo | Qué fabrica | Qué enseña |
|---|---|---|
| `pharma_flow.json` | Comprimidos | Los lotes esperan a que abran QC y QA. Abiertos a todas horas, el plazo baja un tercio. |
| `automotive.json` | Piezas estructurales | Una sola prensa y sus cambios de troquel. Agrupar la misma pieza en las colas ayuda casi tanto como otra prensa. |
| `food.json` | Yogur | Tres tanques de fermentación marcan el ritmo. Un tanque más ayuda más que otra llenadora. |
| `home_care.json` | Detergentes líquidos | Los mezcladores esperan a las líneas de llenado. Cambiar de producto más rápido ayuda; otro mezclador, apenas. |
| `assembly.json` | Bicicletas | Sobran bancos y faltan manos. Una persona más por turno recorta un tercio del plazo; otro banco, apenas. |

Son procesos genéricos con nombres y números inventados. No representan a ninguna empresa.

## Para qué sirve

- **Saber qué mejorar primero**: prueba cada mejora por separado con varias réplicas y las ordena, con `--levers-view` o con el botón de la página 3D.
- **Hacer la hoja de ruta**: aplica la mejor mejora, vuelve a mirar y repite, con `--roadmap-view` o en la página 3D. Con tus importes calcula también el valor anual y en cuánto se paga.
- **Buscar la mejor combinación** de dos, tres o cuatro mejoras, con presupuesto si quieres. Encuentra cambios que solo ayudan juntos (`--combine-view`, o «Mejorar» en la página 3D).
- **Saber qué pedidos llegarán tarde**: carga tu lista en Excel o CSV (pedido, entrega y, si puedes, producto y lotes) y compara tres formas de lanzarlos (`--orders-view`, o «Pedidos» en la página 3D).
- **Contar con las personas**: grupos con sus turnos que las máquinas necesitan para trabajar. En el editor, o con `crews` en el archivo.
- **Ver qué hace cada máquina** en un diagrama de Gantt, su OEE y su energía (con tus kW), en «Planta».
- **Buscar el límite**: cuántos lotes por semana puede dar la planta y cómo crece el plazo al acercarse (`--capacity-view`, o en la página 3D).
- **Parar una máquina** unas horas y ver cuál duele más y cuánto se tarda en recuperar (`--stop-view`, o en la página 3D).
- **Guardar escenarios en la página 3D** y compararlos con el caso base, con «Guardar escenario».
- **Hacer un informe** en español: en PDF desde la página 3D, o con `--report`.
- **Practicar**: cada fábrica trae un reto, un plazo que conseguir con unos pocos puntos para gastar en mejoras.
- **Comparar dos escenarios** con intervalos de confianza, para saber si la mejora es real o azar: `--whatif` y `--whatif-view`.
- **Encontrar el cuello de botella** y ver cómo se mueve: `--bottleneck-view`, `--pareto-view`, `--oee-view`.
- **Decidir reglas**: orden de las colas, límite de lotes en planta (CONWIP), frecuencia de mantenimiento preventivo.
- **Estudiar fallos** (FME-001 a FME-030): cuánto cuestan y qué evita cada control.

## Tu propia planta

**En la página 3D, sin tocar archivos.** Pulsa «+ Crear la mía», o «Editar una copia» en cualquiera de las cinco. Cada paso es una ficha: qué es, cuántas máquinas, cuánto tarda (puedes escribir «20 min»), cambio de producto, averías, horario y quién lo lleva. Se guarda en ese navegador, y puedes copiarla como archivo para usarla con el resto de opciones.

**Desde un histórico de producción.** En la página 3D, pulsa «+ Desde un histórico» y elige un libro de Excel (.xlsx) o un CSV, o pega las filas. La fecha y la hora pueden ir en columnas distintas, y puede haber un título encima. Hacen falta lote, etapa, inicio y fin; mejor si también hay producto y máquina. Si las columnas se llaman de otra forma, dices cuál es cada una. Vale también para líneas rápidas, donde una pieza tarda minutos. El archivo no sale de tu móvil u ordenador. También hay una orden que hace lo mismo:

    python3 -m plantsim.lotlog historico.csv --out mi_planta.json --check ajuste.html

Estima las etapas, las horas, las máquinas, los cambios de producto, los turnos y las horas en que entran lotes, simula la planta, la ajusta hasta que se parece al histórico y lo comprueba con los últimos lotes, que no ha usado. Desde la página puedes abrir esa planta en el gemelo 3D o rellenar con ella las calculadoras de ops-toolkit: va dentro del enlace, no en un servidor. Es un punto de partida para hablar con la planta, no un modelo validado. Para probarlo sin datos propios, `--log-csv` escribe el histórico de cualquier ejemplo:

    python3 -m plantsim examples/home_care.json --log-csv historico.csv

No subas datos reales a un repositorio público.

**A mano.** Copia la que más se parezca y edita las etapas (`stages`): `servers` son las máquinas, `hours` las horas por lote, `changeover` el cambio de producto y `breakdown_p` la probabilidad de avería por lote. Si escribes mal un nombre, el programa te avisa.

## Más información (en inglés)

- [README](README.md): visión general y organización del código.
- [Detalle de cada función](docs/DETAILS.md): método, fuente y qué no se modela.
- [Una línea por página](docs/OVERVIEW.md) y [galería](docs/GALLERY.md).
