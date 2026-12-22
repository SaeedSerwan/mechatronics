# Circuit Bench

A free circuit simulator with lessons and labs for engineering students at the **University of Technology Bahrain**.

**Open it: https://saeedserwan.github.io/mechatronics/**

![The builder with a position servo](assets/img/bench.png)

| Page | What is there |
| --- | --- |
| [Lessons](https://saeedserwan.github.io/mechatronics/lessons.html) | 22 lessons with circuits that run on the page: electronics, telecommunications, mechatronics, Arduino |
| [Examples](https://saeedserwan.github.io/mechatronics/examples.html) | 56 ready circuits, from a voltage divider to a BPSK link, an H-bridge and a PID servo |
| [Labs](https://saeedserwan.github.io/mechatronics/labs.html) | 13 guided labs. Each step is checked by simulating the student's own circuit |
| [Builder](https://saeedserwan.github.io/mechatronics/bench.html) | The free schematic editor and simulator |
| [Guide](https://saeedserwan.github.io/mechatronics/guide.html) | How to use it, all parts, how the solver works |

## What the builder does

- **Drawing:** 78 parts, real part numbers (2N2222, IRF540N, TL072 and others), wires that follow when parts move, rotate, mirror, undo, copy and paste, keyboard shortcuts, touch
- **Simulation:** DC operating point, time domain, frequency response (Bode), sweep of any value, comparison of several values, random part tolerances
- **Measuring:** voltage and current probes, expressions such as `V(out)/V(in)`, vertical and horizontal cursors, zoom, RMS, integral, rise time, overshoot, bandwidth, gain and phase margin, spectrum, THD, X-Y view, eye diagram and constellation
- **Checking:** one button finds loose pins, short circuits, reversed LEDs, missing flyback diodes and overloaded parts
- **On the schematic:** wire colours show voltage, moving dots show current, motors turn, LEDs and lamps light up
- **Arduino:** an Uno runs real sketches inside the simulation, with a code editor, serial monitor in both directions, PWM, Servo, LCD and interrupts
- **Engineering parts:** transistors, op-amps, 555, regulator, logic, flip-flops, counter, ADC, DAC, display, mixers, filters, transfer functions, transmission lines, AM, FM and data sources, noise, DC, stepper and servo motors, three-phase source, PID controllers, relays, sensors
- **Sharing:** links, embedding in Moodle, PNG, SVG, CSV, SPICE netlist and a PDF lab report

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
| `assets/js/check.js` | The rules behind Check my circuit |
| `assets/js/engine.js` | The solver |
| `assets/js/sketch.js` | Translates and runs Arduino sketches |

## Author

**Eng. Saeed Serwan Abdulsattar**, University of Technology Bahrain

Code under the [MIT License](LICENSE). The fonts IBM Plex Sans and Space Grotesk are under the SIL Open Font License. The UTB logo belongs to the University of Technology Bahrain.
