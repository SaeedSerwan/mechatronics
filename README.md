# Circuit Bench

A free circuit simulator with lessons and labs for engineering students at the **University of Technology Bahrain**.

**Open it: https://saeedserwan.github.io/mechatronics/**

![The builder with a position servo](assets/img/bench.png)

| Page | What is there |
| --- | --- |
| [Lessons](https://saeedserwan.github.io/mechatronics/lessons.html) | 12 lessons with circuits that run on the page: electronics, telecommunications, mechatronics |
| [Examples](https://saeedserwan.github.io/mechatronics/examples.html) | 34 ready circuits, from a voltage divider to a BPSK link, an H-bridge and a PID servo |
| [Labs](https://saeedserwan.github.io/mechatronics/labs.html) | 10 guided labs. Each step is checked by simulating the student's own circuit |
| [Builder](https://saeedserwan.github.io/mechatronics/bench.html) | The free schematic editor and simulator |
| [Guide](https://saeedserwan.github.io/mechatronics/guide.html) | How to use it, all parts, how the solver works |

## What the builder does

- **Drawing:** more than 50 parts, wires that follow when parts move, rotate, mirror, undo, copy and paste, keyboard shortcuts, touch
- **Simulation:** DC operating point, time domain, frequency response (Bode), sweep of any value, comparison of several values
- **Measuring:** voltage and current probes, expressions such as `V(out)/V(in)`, two cursors, zoom, RMS, frequency, spectrum
- **On the schematic:** wire colours show voltage, moving dots show current, motors turn, LEDs and lamps light up
- **Engineering parts:** transistors, op-amps, 555, regulator, logic, counter, DAC, mixers, filters, transfer functions, transmission lines, AM, FM and data sources, noise, DC motors, PID controllers, relays, sensors
- **Sharing:** links, embedding in Moodle, PNG, SVG, PDF, CSV and SPICE netlist

Nothing is installed and no account is needed. Circuits stay in the student's browser unless they are shared.

## Run it locally

Open `index.html` in a browser. There is no build step.

The solver is checked against textbook results (RC charging, resonance, 555 period, cable reflections, motor speed and others), and every example, lesson and lab is run:

```bash
node tests/run.js
```

## Add an example, a lesson or a lab

| File | Holds |
| --- | --- |
| `assets/js/examples.js` | Example circuits |
| `assets/js/lessons.js` | Lesson text, formulas, running circuits and questions |
| `assets/js/labs.js` | Lab steps and how each one is checked |
| `assets/js/parts.js` | Part symbols and values |
| `assets/js/engine.js` | The solver |

## Author

**Eng. Saeed Serwan Abdulsattar**, University of Technology Bahrain

Code under the [MIT License](LICENSE). The fonts IBM Plex Sans and Space Grotesk are under the SIL Open Font License. The UTB logo belongs to the University of Technology Bahrain.
