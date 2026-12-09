
class UI {
  constructor(kernel) {
    this.kernel = kernel;
    this.view = "OS";
    this.originalTextNodes = new WeakMap();
    this.originalAttributes = new WeakMap();
    this.bind();
    this.updateViewSwitch();
    this.render();
  }

  el(id) {
    return document.getElementById(id);
  }

  esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[c]));
  }

  bind() {
    this.el("step").addEventListener("click", () => {
      this.pause();
      this.kernel.tick();
      this.render();
    });

    this.el("start").addEventListener("click", () => this.start());
    this.el("pause").addEventListener("click", () => this.pause());

    this.el("reset").addEventListener("click", () => {
      this.pause();
      this.kernel.reset();
      this.render();
    });

    
    this.el("algorithm").addEventListener("change", () => {
      this.pause();
      this.kernel.algorithm = this.el("algorithm").value;
      this.kernel.reset();
      this.render();
    });

    // Switch between OS and Story View.
    this.el("os-view").addEventListener("click", () => {
      this.view = "OS";
      this.updateViewSwitch();
      this.render();
    });

    this.el("story-view").addEventListener("click", () => {
      this.view = "Story";
      this.updateViewSwitch();
      this.render();
    });

    // Apply changes to existing patient tasks.
    this.el("apply-process-edits").addEventListener("click", () => {
      const edits = this.kernel.processDefinitions
        .filter(p => ["P1", "P2", "P3"].includes(p.pid))
        .map(p => ({
          pid: p.pid,
          name: this.el(`edit-${p.pid}-name`).value.trim(),
          arrival: Number(this.el(`edit-${p.pid}-arrival`).value),
          cpuBurst: Number(this.el(`edit-${p.pid}-burst`).value)
        }));

      if (edits.some(p =>
        !p.name ||
        !Number.isInteger(p.arrival) ||
        p.arrival < 0 ||
        !Number.isInteger(p.cpuBurst) ||
        p.cpuBurst < 1
      )) {
        alert("Enter a name, an Arrival Time of 0 or higher, and a CPU Burst Time of at least 1 for every process.");
        return;
      }

      this.pause();
      this.kernel.updateProcessDefinitions(edits);
      this.render();
    });

    // Create a new process.
    this.el("create-process").addEventListener("click", () => {
      const name = this.el("new-name").value.trim() || "New patient";
      const arrival = Number(this.el("new-arrival").value);
      const burst = Number(this.el("new-burst").value);
      const parent = this.el("parent-process").value || null;

      if (
        !Number.isInteger(arrival) ||
        arrival < 0 ||
        !Number.isInteger(burst) ||
        burst < 1
      ) {
        alert("Arrival Time must be 0 or higher, and CPU Burst Time must be at least 1.");
        return;
      }

      this.kernel.createProcess(name, arrival, burst, parent);
      this.render();
    });

    // Existing process controls.
    this.el("terminate-process").addEventListener("click", () => {
      this.kernel.terminateProcess(this.el("process-select").value);
      this.render();
    });

    this.el("create-thread").addEventListener("click", () => {
      this.kernel.createThread(
        this.el("process-select").value,
        this.el("thread-name").value || "Worker thread"
      );
      this.render();
    });

    this.el("join-thread").addEventListener("click", () => {
      this.kernel.joinThread(
        this.el("process-select").value,
        this.el("thread-select").value
      );
      this.render();
    });

    this.el("finish-thread").addEventListener("click", () => {
      this.kernel.finishThread(this.el("thread-select").value);
      this.render();
    });

    this.el("request-io").addEventListener("click", () => {
      this.kernel.requestIO(
        this.el("process-select").value,
        this.el("io-duration").value
      );
      this.render();
    });

    this.el("yield-cpu").addEventListener("click", () => {
      this.kernel.yieldCPU(this.el("process-select").value);
      this.render();
    });

    // PCB table: I/O and Kill buttons.
    this.el("pcb-body").addEventListener("click", event => {
      const button = event.target.closest("button[data-action]");

      if (!button) return;

      const pid = button.dataset.pid;

      if (button.dataset.action === "io") {
        const duration = Number(this.el("io-duration").value) || 2;
        this.kernel.requestIO(pid, duration);
      }

      else if (button.dataset.action === "kill") {
        this.kernel.terminateProcess(pid);
      }

      this.render();
    });
  }

  start() {
    this.pause();

    this.timer = setInterval(() => {
      this.kernel.tick();
      this.render();

      if (this.kernel.finished) {
        this.pause();
      }
    }, 700);
  }

  pause() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  groupGantt(gantt) {
    const groups = [];

    for (const cell of gantt) {
      const last = groups[groups.length - 1];

      if (
        last &&
        last.pid === cell.pid &&
        last.end === cell.time
      ) {
        last.end = cell.time + 1;
        last.cells.push(cell);
      } else {
        groups.push({
          pid: cell.pid,
          name: cell.name,
          start: cell.time,
          end: cell.time + 1,
          cells: [cell]
        });
      }
    }

    return groups;
  }

  renderProcessEditor() {
    const editableProcesses = this.kernel.processDefinitions.filter(
      p => ["P1", "P2", "P3"].includes(p.pid)
    );

    this.el("existing-process-editor").innerHTML =
      editableProcesses.map(p => `
        <div class="process-editor-card">
          <strong>${this.esc(p.pid)}</strong>

          <label>Patient / Process Name
            <input
              id="edit-${p.pid}-name"
              type="text"
              value="${this.esc(p.name)}"
            >
          </label>

          <label>Arrival Time (AT)
            <input
              id="edit-${p.pid}-arrival"
              type="number"
              min="0"
              step="1"
              value="${p.arrival}"
            >
          </label>

          <label>CPU Burst Time (BT)
            <input
              id="edit-${p.pid}-burst"
              type="number"
              min="1"
              step="1"
              value="${p.cpuBurst}"
            >
          </label>
        </div>
      `).join("");
  }

  render(updateSlider = true) {
    const k = this.kernel;
    const active = k.processes.filter(
      p => p.state !== "Terminated"
    );

    this.renderProcessEditor();

    this.el("mode-indicator").textContent =
      `${k.mode} Mode · ${
        k.mode === "Kernel"
          ? "OS managing / system call"
          : "User process execution"
      }`;

    // Ready Queue.
    this.el("ready-queue").innerHTML =
      k.scheduler.getNames()
        .map(x => `<span class="chip">${this.esc(x)}</span>`)
        .join("") || '<span class="muted">Empty</span>';

    // Process Control Block (PCB) List.
    this.el("pcb-body").innerHTML = k.processes.map(p => {
      const pcValue = Number(p.pc) || 0;

      const pcDisplay =
        `0x${pcValue.toString(16).toUpperCase().padStart(2, "0")}`;

      const terminated = p.state === "Terminated";

      return `
        <tr>
          <td><strong>${this.esc(p.pid)}</strong></td>

          <td>${this.esc(p.name)}</td>

          <td>${p.arrival}</td>

          <td>${p.cpuBurstTotal}</td>

          <td>${p.remaining}</td>

          <td>${p.priority}</td>

          <td><code>${pcDisplay}</code></td>

          <td>
            <span class="state-badge">
              ${this.esc(p.state)}
            </span>
          </td>

          <td>
            <button
              type="button"
              data-action="io"
              data-pid="${this.esc(p.pid)}"
              ${terminated ? "disabled" : ""}
            >
              I/O (${Number(this.el("io-duration").value) || 2}t)
            </button>

            <button
              type="button"
              data-action="kill"
              data-pid="${this.esc(p.pid)}"
              ${terminated ? "disabled" : ""}
            >
              Kill
            </button>
          </td>
        </tr>
      `;
    }).join("");

    // Thread Control Blocks.
    this.el("threads").innerHTML = k.processes.map(p => `
      <div class="thread-card">
        <strong>
          ${this.esc(p.pid)} · ${this.esc(p.name)}
        </strong>

        ${p.threads.map(t => `
          <div class="tcb">
            <b>${this.esc(t.tid)}</b> —
            ${this.esc(t.name)} ·
            State: ${this.esc(t.state)} ·
            PC: ${t.pc}

            <br>

            <small>
              Registers: ${this.esc(JSON.stringify(t.registers))}
            </small>

            <br>

            <small>
              Shared: ${this.esc(t.sharedResources.join(", "))}
            </small>

            <br>

            <small>
              Private: ${this.esc(t.privateResources.join(", "))}
            </small>
          </div>
        `).join("")}
      </div>
    `).join("");

    // Performance Metrics.
    const completed = k.processes.filter(
      p => p.finishTime !== null
    );

    const avg = fn =>
      completed.length
        ? (
            completed.reduce((sum, p) => sum + fn(p), 0) /
            completed.length
          ).toFixed(2)
        : "—";

    this.el("metrics").innerHTML = `
      <div class="metric-grid">

        <div class="metric">
          Average waiting
          <strong>${avg(p => p.waitTime)}</strong>
        </div>

        <div class="metric">
          Average turnaround
          <strong>${avg(p => p.finishTime - p.arrival)}</strong>
        </div>

        <div class="metric">
          Average response
          <strong>${avg(p => p.responseTime ?? 0)}</strong>
        </div>

      </div>

      <p>
        Context switches:
        <strong>${k.contextSwitches}</strong>
      </p>
    `;

    // Kernel Log.
    this.el("kernel-log").innerHTML =
      k.logs.slice().reverse()
        .map(line => `<div>${this.esc(line)}</div>`)
        .join("");

    // Gantt Chart.
    const ganttGroups = this.groupGantt(k.gantt);
    const ganttElement = this.el("gantt");

    ganttElement.classList.add("grouped-gantt");

    ganttElement.innerHTML = ganttGroups.map((group, i) => `
      <div
        class="gantt-cell ${group.pid ? "" : "idle"}"
        data-index="${i}"
        style="--duration: ${group.end - group.start}"
        title="${this.esc(group.cells.map(c => c.reason).join(" "))}"
      >
        <strong>${this.esc(group.pid || "IDLE")}</strong>
        <small>${group.start} – ${group.end}</small>
      </div>
    `).join("");

    ganttElement.querySelectorAll(".gantt-cell").forEach(el => {
      el.addEventListener("click", () => {
        const group = ganttGroups[Number(el.dataset.index)];

        this.el("explanation").textContent =
          this.view === "OS"
            ? group.cells.map(c => c.reason).join(" ")
            : group.pid
              ? `${group.name}: clinic work was performed from time ${group.start} to ${group.end}.`
              : `The clinic treatment unit was available from time ${group.start} to ${group.end}.`;
      });
    });

    // Scheduling Table.
    const schedulingTable = this.el("scheduling-table-wrap");

    schedulingTable.hidden = false;

    this.el("scheduling-table-body").innerHTML =
      k.processes.map(p => {
        const completed = p.finishTime !== null;

        const ct = completed ? p.finishTime : "—";

        const tat = completed
          ? p.finishTime - p.arrival
          : "—";

        return `
          <tr>
            <td>${this.esc(p.pid)} – ${this.esc(p.name)}</td>
            <td>${p.arrival}</td>
            <td>${p.cpuBurstTotal}</td>
            <td>${ct}</td>
            <td>${tat}</td>
            <td>${p.waitTime}</td>
          </tr>
        `;
      }).join("");

    // Process Selection Dropdowns.
    const processOptions = k.processes.map(p => `
      <option value="${this.esc(p.pid)}">
        ${this.esc(p.pid)} — ${this.esc(p.name)}
        (${this.esc(p.state)})
      </option>
    `).join("");

    ["process-select", "parent-process"].forEach(id => {
      const node = this.el(id);
      const old = node.value;

      node.innerHTML =
        (id === "parent-process"
          ? '<option value="">No parent (independent)</option>'
          : "") + processOptions;

      if ([...node.options].some(o => o.value === old)) {
        node.value = old;
      }
    });

    // Thread Selection Dropdown.
    const threads = k.processes.flatMap(p =>
      p.threads.map(t => ({
        ...t,
        label: `${t.tid} — ${t.name} (${t.state})`
      }))
    );

    const threadSelect = this.el("thread-select");
    const oldThread = threadSelect.value;

    threadSelect.innerHTML = threads.map(t => `
      <option value="${this.esc(t.tid)}">
        ${this.esc(t.label)}
      </option>
    `).join("");

    if (threads.some(t => t.tid === oldThread)) {
      threadSelect.value = oldThread;
    }

    // Time Slider.
    if (updateSlider) {
      const slider = this.el("slider");
      slider.max = Math.max(0, k.history.length - 1);
      slider.value = slider.max;
    }

    this.el("time-label").textContent = `Time ${k.time}`;

    this.el("explanation").textContent =
      k.finished
        ? "All processes have completed."
        : "Select a Gantt chart block to inspect what happened.";

    this.applyViewLabels();
  }

  applyViewLabels() {
    const translations = [
      ["CPU Treatment Timeline", "Clinic Treatment Timeline"],
      ["Each block represents one time unit of CPU service.", "Each block represents one time unit of treatment."],
      ["Context switch: CPU assigned to", "Treatment handoff: treatment unit assigned to"],
      ["arrived and entered Ready", "arrived and joined the waiting room"],
      ["used its time quantum and was preempted", "finished its treatment slot and returned to the waiting room"],
      ["requested I/O and entered Waiting", "requested external care and is awaiting care"],
      ["completed requested I/O and returned to Ready", "completed external care and returned to the waiting room"],
      ["executed one CPU unit", "completed one treatment unit"],
      ["CPU was idle", "the treatment unit was available"],
      ["OS managing / system call", "clinic management / clinic action"],
      ["User process execution", "patient care in progress"],
      ["Average turnaround", "Average total treatment time"],
      ["Average response", "Average response time"],
      ["Context switches", "Treatment handoffs"],
      ["Scheduling Results", "Treatment Summary"],
      ["Arrival, burst, completion, turnaround, and waiting times.", "Arrival, treatment duration, completion, total time, and waiting times."],
      ["Why this scheduling decision?", "Why this treatment order?"],
      ["Edit Existing Processes", "Edit Patient Tasks"],
      ["Change the patient name, arrival time, and CPU burst before running the simulation.", "Change the patient name, arrival time, and treatment duration before running the simulation."],
      ["Apply Process Changes", "Apply Patient Task Changes"],
      ["Clinic System Calls", "Clinic Actions"],
      ["Perform kernel operations while the simulation is running.", "Perform clinic operations while the simulation is running."],
      ["Register a Patient Process", "Register a Patient Task"],
      ["Patient / process name", "Patient / task name"],
      ["CPU Burst Time", "Treatment Duration"],
      ["Parent process", "Parent patient task"],
      ["Care Team & Process Actions", "Care Team & Patient Task Actions"],
      ["Selected process", "Selected patient task"],
      ["Selected thread", "Selected care-team member"],
      ["New thread name", "New care-team member name"],
      ["I/O duration", "External care duration"],
      ["Join thread", "Wait for team member"],
      ["Finish thread", "Finish team member task"],
      ["Request I/O", "Request external care"],
      ["Yield CPU", "Release treatment unit"],
      ["Terminate process", "Complete patient task"],
      ["Ready queue · processes waiting for CPU time", "Patients waiting for treatment"],
      ["Scheduling averages and context switches", "Treatment timing averages and handoffs"],
      ["Patient Process Records", "Patient Task Records"],
      ["Process Control Block", "Patient Task Record"],
      ["current process details", "current patient task details"],
      ["Care Team Directory", "Care Team Directory"],
      ["Threads, their states, and shared or private resources.", "Care-team members, their states, and shared or individual resources."],
      ["Kernel Activity Log", "Clinic Activity Log"],
      ["System calls, scheduling decisions, and process events.", "Clinic actions, treatment decisions, and patient task events."],
      ["Simulation Controls", "Clinic Controls"],
      ["Scheduling algorithm", "Treatment scheduling"],
      ["Kernel Mode", "Clinic Management Mode"],
      ["User Mode", "Care Delivery Mode"],
      ["Context switch", "Treatment handoff"],
      ["Processes", "Patient Tasks"],
      ["processes", "patient tasks"],
      ["Process", "Patient Task"],
      ["process", "patient task"],
      ["Threads", "Care Team Members"],
      ["threads", "care-team members"],
      ["Thread", "Care Team Member"],
      ["thread", "care-team member"],
      ["CPU", "treatment unit"],
      ["IDLE", "AVAILABLE"],
      ["Running", "Under Treatment"],
      ["Waiting", "Awaiting Care"],
      ["Terminated", "Completed"],
      ["Ready", "Awaiting Treatment"],
      ["New", "Registered"],
    ];

    const headerTranslations = {
      "PID": "PATIENT ID",
      "NAME": "PATIENT",
      "ARRIVAL": "ARRIVAL",
      "BURST": "TREATMENT",
      "REMAINING": "TIME LEFT",
      "PRIORITY": "PRIORITY",
      "PC": "STEP",
      "STATE": "STATUS",
      "ACTIONS": "ACTIONS",
      "Process": "Patient Task",
      "AT": "ARRIVAL",
      "BT": "TREATMENT",
      "CT / ET": "COMPLETION",
      "TAT": "TOTAL TIME",
      "WT": "WAITING"
    };

    const translate = value => {
      if (this.view !== "Story") return value;

      const trimmed = value.trim();

      if (Object.prototype.hasOwnProperty.call(headerTranslations, trimmed)) {
        return value.replace(trimmed, headerTranslations[trimmed]);
      }

      let result = value;

      for (const [from, to] of translations) {
        const escaped = from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        result = result.replace(new RegExp(escaped, "gi"), to);
      }

      return result;
    };

    // Translate visible text only.
    // IDs, values, calculations, and program data stay untouched.
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT
    );

    let node;

    while ((node = walker.nextNode())) {
      const parentTag = node.parentElement?.tagName;

      if (["SCRIPT", "STYLE", "NOSCRIPT"].includes(parentTag)) continue;

      if (!this.originalTextNodes.has(node)) {
        this.originalTextNodes.set(node, node.nodeValue);
      }

      node.nodeValue = translate(
        this.originalTextNodes.get(node)
      );
    }

    // Translate placeholders, titles, and accessibility labels.
    document.querySelectorAll(
      "[placeholder], [title], [aria-label]"
    ).forEach(element => {
      if (!this.originalAttributes.has(element)) {
        this.originalAttributes.set(element, {
          placeholder: element.getAttribute("placeholder"),
          title: element.getAttribute("title"),
          ariaLabel: element.getAttribute("aria-label")
        });
      }

      const original = this.originalAttributes.get(element);

            if (this.view === "Story") {
        if (original.placeholder !== null) {
          element.setAttribute(
            "placeholder",
            translate(original.placeholder)
          );
        }

        if (original.title !== null) {
          element.setAttribute(
            "title",
            translate(original.title)
          );
        }

        if (original.ariaLabel !== null) {
          element.setAttribute(
            "aria-label",
            translate(original.ariaLabel)
          );
        }
      } else {
        if (original.placeholder !== null) {
          element.setAttribute("placeholder", original.placeholder);
        } else {
          element.removeAttribute("placeholder");
        }

        if (original.title !== null) {
          element.setAttribute("title", original.title);
        } else {
          element.removeAttribute("title");
        }

        if (original.ariaLabel !== null) {
          element.setAttribute("aria-label", original.ariaLabel);
        } else {
          element.removeAttribute("aria-label");
        }
      }
    });
  }
}
