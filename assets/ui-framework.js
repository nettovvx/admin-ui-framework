(function () {
  const DEFAULTS = {
    role: "viewer",
    theme: "light",
    themeColors: {},
    endpoints: {
      overview: "/api/ui/overview",
      services: "/api/ui/services",
      health: "/api/ui/health",
      entities: "/api/ui/entities",
      telemetry: "/api/ui/telemetry",
      configJson: "/api/ui/config/json",
      configEnv: "/api/ui/config/env",
      restartAll: "/api/ui/actions/restart-all",
      rebootHost: "/api/ui/actions/reboot-host"
    }
  };

  function byId(id) {
    return document.getElementById(id);
  }

  function escapeHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function trendClass(value) {
    const raw = String(value || "").trim();
    if (raw.startsWith("+")) return "up";
    if (raw.startsWith("-")) return "down";
    return "flat";
  }

  function toast(message, isError) {
    const box = document.createElement("div");
    box.className = `toast ${isError ? "error" : "ok"}`;
    box.textContent = message;
    document.body.appendChild(box);
    requestAnimationFrame(function () {
      box.classList.add("show");
    });
    setTimeout(function () {
      box.classList.remove("show");
      setTimeout(function () {
        box.remove();
      }, 220);
    }, 2200);
  }

  function mergeConfig(userConfig) {
    return {
      ...DEFAULTS,
      ...(userConfig || {}),
      endpoints: {
        ...DEFAULTS.endpoints,
        ...((userConfig && userConfig.endpoints) || {})
      },
      themeColors: {
        ...((window.AdminUIThemeColors && typeof window.AdminUIThemeColors === "object") ? window.AdminUIThemeColors : {}),
        ...((userConfig && userConfig.themeColors) || {})
      }
    };
  }

  function validateJsonSource(text) {
    try {
      JSON.parse(text);
      return { ok: true, message: "json valid" };
    } catch (error) {
      return { ok: false, message: `json parse: ${error.message}` };
    }
  }

  function validateEnvSource(text) {
    const lines = String(text || "").split("\n");
    for (let i = 0; i < lines.length; i += 1) {
      const row = lines[i].trim();
      if (!row || row.startsWith("#")) continue;
      if (!row.includes("=")) {
        return { ok: false, message: `line ${i + 1}: missing '='` };
      }
      const key = row.split("=", 1)[0].trim();
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
        return { ok: false, message: `line ${i + 1}: invalid key` };
      }
    }
    return { ok: true, message: "env valid" };
  }

  function createAceEditor(nodeId, mode) {
    if (!window.ace) return null;
    const node = byId(nodeId);
    if (!node) return null;
    const editor = window.ace.edit(nodeId, {
      mode: mode === "env" ? "ace/mode/sh" : "ace/mode/json",
      theme: document.documentElement.getAttribute("data-theme") === "dark" ? "ace/theme/monokai" : "ace/theme/textmate",
      fontSize: 13,
      showPrintMargin: false,
      tabSize: 2,
      useSoftTabs: true,
      wrap: true
    });
    editor.session.setUseWorker(false);
    return editor;
  }

  class UIFramework {
    constructor(config) {
      this.config = mergeConfig(config);
      this.editors = new Map();
      this.access = window.AdminUIAccess || {};
      this.currentTheme = "light";
      this.lineChart = null;
    }

    withRole(url) {
      const target = new URL(url, window.location.origin);
      target.searchParams.set("as", this.config.role || "viewer");
      return `${target.pathname}${target.search}`;
    }

    async callApi(url, options) {
      const response = await fetch(this.withRole(url), {
        headers: { "Content-Type": "application/json" },
        ...(options || {})
      });
      if (!response.ok) {
        const body = await response.text();
        throw new Error(body || `HTTP ${response.status}`);
      }
      const type = response.headers.get("content-type") || "";
      return type.includes("application/json") ? response.json() : response.text();
    }

    applyAccess() {
      document.querySelectorAll("[data-access]").forEach((node) => {
        const key = node.getAttribute("data-access");
        const allowed = Boolean(this.access[key]);
        if (!allowed) {
          node.setAttribute("data-hidden-by-access", "1");
        }
      });
    }

    normalizeCssVarName(key) {
      if (!key) return null;
      if (key.startsWith("--")) return key;
      return `--${String(key).replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`)}`;
    }

    applyThemeColors(colors) {
      if (!colors || typeof colors !== "object") return;
      const root = document.documentElement;
      Object.entries(colors).forEach(([key, value]) => {
        if (value == null || value === "") return;
        const cssVar = this.normalizeCssVarName(String(key));
        if (!cssVar) return;
        root.style.setProperty(cssVar, String(value));
      });
    }

    setTheme(theme) {
      const mode = theme === "dark" ? "dark" : "light";
      this.currentTheme = mode;
      document.documentElement.setAttribute("data-theme", mode);
      try {
        localStorage.setItem("admin-ui-theme", mode);
      } catch (error) {
        // ignore localStorage failures
      }

      const btn = byId("btn-theme-toggle");
      if (btn) {
        btn.textContent = `theme: ${mode}`;
      }

      const aceTheme = mode === "dark" ? "ace/theme/monokai" : "ace/theme/textmate";
      this.editors.forEach((editor) => {
        editor.setTheme(aceTheme);
      });

      if (this.lineChart) {
        const isDark = mode === "dark";
        const axis = isDark ? "#9eb2d3" : "#5f7198";
        const grid = isDark ? "rgba(120,147,190,0.22)" : "#dce5f7";
        const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#357fff";
        this.lineChart.options.scales.x.ticks.color = axis;
        this.lineChart.options.scales.y.ticks.color = axis;
        this.lineChart.options.scales.x.grid.color = grid;
        this.lineChart.options.scales.y.grid.color = grid;
        this.lineChart.data.datasets[0].borderColor = accent;
        this.lineChart.data.datasets[0].pointBorderColor = accent;
        this.lineChart.data.datasets[0].pointBackgroundColor = accent;
        this.lineChart.update();
      }
    }

    initTheme() {
      let theme = "light";
      try {
        theme = localStorage.getItem("admin-ui-theme") || this.config.theme || "light";
      } catch (error) {
        theme = this.config.theme || "light";
      }
      this.setTheme(theme);
      this.applyThemeColors(this.config.themeColors);

      const toggle = byId("btn-theme-toggle");
      if (toggle) {
        toggle.addEventListener("click", () => {
          this.setTheme(this.currentTheme === "dark" ? "light" : "dark");
        });
      }
    }

    bindButtons() {
      const toastBtn = byId("btn-toast-demo");
      if (toastBtn) {
        toastBtn.addEventListener("click", () => {
          toast("Demo toast: component .toast");
        });
      }

      const refreshBtn = byId("btn-refresh");
      if (refreshBtn) {
        refreshBtn.addEventListener("click", async () => {
          await Promise.all([this.loadOverview(), this.loadServices(), this.loadHealth()]);
          toast("Dashboard updated");
        });
      }

      const restartBtn = byId("btn-restart-all");
      if (restartBtn) {
        restartBtn.addEventListener("click", async () => {
          try {
            await this.callApi(this.config.endpoints.restartAll, { method: "POST" });
            toast("Restart requested");
          } catch (error) {
            toast(error.message, true);
          }
        });
      }

      const rebootBtn = byId("btn-reboot");
      if (rebootBtn) {
        rebootBtn.addEventListener("click", async () => {
          try {
            await this.callApi(this.config.endpoints.rebootHost, { method: "POST" });
            toast("Reboot requested");
          } catch (error) {
            toast(error.message, true);
          }
        });
      }

      const refreshTelemetryBtn = byId("btn-refresh-telemetry");
      if (refreshTelemetryBtn) {
        refreshTelemetryBtn.addEventListener("click", async () => {
          await this.loadTelemetry();
          toast("Telemetry refreshed");
        });
      }

      const saveJsonBtn = byId("btn-save-json");
      if (saveJsonBtn) {
        saveJsonBtn.addEventListener("click", async () => {
          const editor = this.editors.get("editor-json-config");
          if (!editor) return;
          const content = editor.getValue();
          const check = validateJsonSource(content);
          this.renderStatus("editor-json-status", check);
          if (!check.ok) return;
          try {
            await this.callApi(this.config.endpoints.configJson, {
              method: "PUT",
              body: JSON.stringify({ content })
            });
            toast("JSON config saved");
          } catch (error) {
            toast(error.message, true);
          }
        });
      }

      const saveEnvBtn = byId("btn-save-env");
      if (saveEnvBtn) {
        saveEnvBtn.addEventListener("click", async () => {
          const editor = this.editors.get("editor-env-config");
          if (!editor) return;
          const content = editor.getValue();
          const check = validateEnvSource(content);
          this.renderStatus("editor-env-status", check);
          if (!check.ok) return;
          try {
            await this.callApi(this.config.endpoints.configEnv, {
              method: "PUT",
              body: JSON.stringify({ content })
            });
            toast("ENV config saved");
          } catch (error) {
            toast(error.message, true);
          }
        });
      }

      const colorDefaultBtn = byId("btn-color-default");
      if (colorDefaultBtn) {
        colorDefaultBtn.addEventListener("click", () => {
          this.applyThemeColors({
            accent: this.currentTheme === "dark" ? "#62a0ff" : "#2f7cff",
            bg: this.currentTheme === "dark" ? "#10141d" : "#eef3fb",
            text: this.currentTheme === "dark" ? "#e7edf9" : "#1f2b46"
          });
          toast("Default palette applied");
        });
      }

      const colorOceanBtn = byId("btn-color-ocean");
      if (colorOceanBtn) {
        colorOceanBtn.addEventListener("click", () => {
          this.applyThemeColors({
            accent: "#2e9fff",
            accentSoft: this.currentTheme === "dark" ? "#22425d" : "#d9f0ff",
            line: this.currentTheme === "dark" ? "#2c4f69" : "#bdd9ef"
          });
          toast("Ocean palette applied");
        });
      }

      const colorAmberBtn = byId("btn-color-amber");
      if (colorAmberBtn) {
        colorAmberBtn.addEventListener("click", () => {
          this.applyThemeColors({
            accent: "#e09b2d",
            accentSoft: this.currentTheme === "dark" ? "#4b3b26" : "#fff2d9",
            line: this.currentTheme === "dark" ? "#635036" : "#ead3a8"
          });
          toast("Amber palette applied");
        });
      }
    }

    renderStatus(id, result) {
      const node = byId(id);
      if (!node) return;
      node.textContent = result.message;
      node.classList.remove("ok", "warn", "bad");
      node.classList.add(result.ok ? "ok" : "bad");
    }

    renderRings() {
      document.querySelectorAll(".progress-ring[data-value]").forEach((node) => {
        const value = Number(node.getAttribute("data-value") || "0");
        node.style.setProperty("--value", String(Math.max(0, Math.min(100, value))));
      });
    }

    renderPermissionList() {
      const target = byId("ui-permission-list");
      if (!target) return;
      const keys = Object.keys(this.access).sort();
      target.innerHTML = keys
        .map((key) => {
          const yes = this.access[key] ? "allowed" : "denied";
          const cls = this.access[key] ? "ok" : "bad";
          return `<div class="permission-item"><code>${escapeHtml(key)}</code><span class="status-badge ${cls}">${yes}</span></div>`;
        })
        .join("");
    }

    renderLineChart(series, options) {
      const canvas = byId("ui-line-chart-canvas");
      if (!canvas || !window.Chart) return;
      const opts = options || {};
      const yUnit = opts.yUnit || "";
      const xUnit = opts.xUnit || "";
      const xTitle = opts.xTitle || "";
      const xLabels = Array.isArray(opts.xLabels) ? opts.xLabels : [];
      const labels = series.map((_, index) => {
        if (xLabels[index]) return xLabels[index];
        return xUnit ? `${index + 1}${xUnit}` : String(index + 1);
      });

      const isDark = this.currentTheme === "dark";
      const axis = isDark ? "#9eb2d3" : "#5f7198";
      const grid = isDark ? "rgba(120,147,190,0.22)" : "#dce5f7";
      const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#357fff";

      if (this.lineChart) {
        this.lineChart.destroy();
      }

      this.lineChart = new window.Chart(canvas.getContext("2d"), {
        type: "line",
        data: {
          labels,
          datasets: [
            {
              data: series,
              borderColor: accent,
              borderWidth: 2.5,
              pointRadius: 3,
              pointHoverRadius: 5,
              pointBorderWidth: 1.5,
              pointBackgroundColor: accent,
              pointBorderColor: accent,
              tension: 0.34,
              fill: true,
              backgroundColor: isDark ? "rgba(98,160,255,0.15)" : "rgba(53,127,255,0.14)"
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: {
            mode: "nearest",
            intersect: false,
            axis: "x"
          },
          plugins: {
            legend: { display: false },
            tooltip: {
              enabled: true,
              displayColors: false,
              callbacks: {
                title: function (items) {
                  return items && items[0] ? String(items[0].label) : "";
                },
                label: function (item) {
                  const value = item.parsed.y;
                  return `${value}${yUnit}`;
                }
              }
            }
          },
          scales: {
            x: {
              grid: { color: grid, drawBorder: false },
              ticks: {
                color: axis,
                autoSkip: true,
                maxRotation: 0,
                minRotation: 0,
                maxTicksLimit: 8
              },
              title: {
                display: Boolean(xTitle),
                text: xTitle,
                color: axis
              }
            },
            y: {
              grid: { color: grid, drawBorder: false },
              ticks: {
                color: axis,
                callback: function (value) {
                  return `${value}${yUnit}`;
                }
              },
              title: {
                display: Boolean(yUnit),
                text: yUnit ? `Y (${yUnit})` : "",
                color: axis
              }
            }
          }
        }
      });
    }

    renderBarChart(rows) {
      const target = byId("ui-bar-chart");
      if (!target) return;
      target.innerHTML = rows
        .map((row) => {
          return `<div class="bar-row"><span>${escapeHtml(row.label)}</span><div class="bar-track"><div class="bar-fill" style="width:${row.value}%"></div></div><strong>${row.value}%</strong></div>`;
        })
        .join("");
    }

    async loadOverview() {
      const target = byId("ui-metrics-grid");
      if (!target) return;
      try {
        const data = await this.callApi(this.config.endpoints.overview);
        const metrics = data.metrics || {};
        target.innerHTML = Object.entries(metrics)
          .map(([k, v]) => `<div class="stat-item"><span>${escapeHtml(k)}</span><strong>${escapeHtml(v.value)}</strong><em class="trend ${trendClass(v.trend)}">${escapeHtml(v.trend || "")}</em></div>`)
          .join("");
      } catch (error) {
        target.innerHTML = `<div class="notice warn">${escapeHtml(error.message)}</div>`;
      }
    }

    async loadServices() {
      const target = byId("ui-services-table");
      if (!target) return;
      try {
        const data = await this.callApi(this.config.endpoints.services);
        const rows = data.services || [];
        target.innerHTML = `<table class="data-table"><thead><tr><th>Service</th><th>Status</th><th>Version</th></tr></thead><tbody>${rows
          .map((row) => {
            const cls = row.status === "ok" ? "ok" : row.status === "warn" ? "warn" : "bad";
            return `<tr><td>${escapeHtml(row.name)}</td><td><span class="status-badge ${cls}">${escapeHtml(row.status)}</span></td><td>${escapeHtml(row.version)}</td></tr>`;
          })
          .join("")}</tbody></table>`;
      } catch (error) {
        target.innerHTML = `<div class="notice warn">${escapeHtml(error.message)}</div>`;
      }
    }

    async loadHealth() {
      const target = byId("ui-health-list");
      if (!target) return;
      try {
        const data = await this.callApi(this.config.endpoints.health);
        const checks = data.checks || [];
        target.innerHTML = checks
          .map((check) => {
            const cls = check.status === "ok" ? "ok" : check.status === "warn" ? "warn" : "bad";
            return `<div class="tile-row"><span>${escapeHtml(check.name)}</span><span class="status-badge ${cls}">${escapeHtml(check.status)}</span></div>`;
          })
          .join("");
      } catch (error) {
        target.innerHTML = `<div class="notice warn">${escapeHtml(error.message)}</div>`;
      }
    }

    async loadEntities() {
      const target = byId("ui-entities-grid");
      if (!target) return;
      try {
        const data = await this.callApi(this.config.endpoints.entities);
        const items = data.entities || [];
        target.innerHTML = items
          .map((item) => `<article class="entity-card"><h4>${escapeHtml(item.name)}</h4><p>type: ${escapeHtml(item.type)}</p><p>devices: ${escapeHtml(item.devices)}</p></article>`)
          .join("");
      } catch (error) {
        target.innerHTML = `<div class="notice warn">${escapeHtml(error.message)}</div>`;
      }
    }

    async loadTelemetry() {
      try {
        const data = await this.callApi(this.config.endpoints.telemetry);
        const feed = byId("ui-telemetry-feed");
        if (feed) {
          const events = data.events || [];
          feed.innerHTML = events
            .map((row) => `<div class="feed-item"><time>${escapeHtml(row.time)}</time>${escapeHtml(row.message)}</div>`)
            .join("");
        }

        this.renderLineChart(data.series || [40, 52, 36, 66, 72, 58, 80], {
          yUnit: data.y_unit || "%",
          xUnit: data.x_unit || "",
          xTitle: data.x_title || "",
          xLabels: data.x_labels || []
        });
        this.renderBarChart(data.bars || []);
      } catch (error) {
        const feed = byId("ui-telemetry-feed");
        if (feed) {
          feed.innerHTML = `<div class="notice warn">${escapeHtml(error.message)}</div>`;
        }
      }
    }

    async loadEditors() {
      const jsonEditor = createAceEditor("editor-json-config", "json");
      if (jsonEditor) {
        this.editors.set("editor-json-config", jsonEditor);
        jsonEditor.session.on("change", () => {
          this.renderStatus("editor-json-status", validateJsonSource(jsonEditor.getValue()));
        });
      }

      const envEditor = createAceEditor("editor-env-config", "env");
      if (envEditor) {
        this.editors.set("editor-env-config", envEditor);
        envEditor.session.on("change", () => {
          this.renderStatus("editor-env-status", validateEnvSource(envEditor.getValue()));
        });
      }

      if (jsonEditor) {
        try {
          const jsonData = await this.callApi(this.config.endpoints.configJson);
          jsonEditor.setValue(jsonData.content || "{}", -1);
          this.renderStatus("editor-json-status", validateJsonSource(jsonEditor.getValue()));
        } catch (error) {
          this.renderStatus("editor-json-status", { ok: false, message: error.message });
        }
      }

      if (envEditor) {
        try {
          const envData = await this.callApi(this.config.endpoints.configEnv);
          envEditor.setValue(envData.content || "", -1);
          this.renderStatus("editor-env-status", validateEnvSource(envEditor.getValue()));
        } catch (error) {
          this.renderStatus("editor-env-status", { ok: false, message: error.message });
        }
      }
    }

    async init() {
      this.applyAccess();
      this.initTheme();
      this.bindButtons();
      this.renderRings();
      this.renderPermissionList();
      await Promise.all([
        this.loadOverview(),
        this.loadServices(),
        this.loadHealth(),
        this.loadEntities(),
        this.loadTelemetry(),
        this.loadEditors()
      ]);
    }
  }

  window.AdminUIFramework = {
    create: function (config) {
      return new UIFramework(config);
    },
    validateJsonSource,
    validateEnvSource,
    applyThemeColors: function (colors) {
      const ui = new UIFramework({});
      ui.applyThemeColors(colors || {});
    }
  };
})();
