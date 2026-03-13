(function () {
  const DEFAULTS = {
    assetsBaseUrl: "/assets",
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
    },
    selectors: {
      metrics: "ui-metrics",
      services: "ui-services",
      health: "ui-health",
      serviceCards: "ui-service-cards",
      entities: "ui-entities",
      telemetry: "ui-telemetry",
      editorJson: "editor-json-config",
      editorJsonStatus: "editor-json-status",
      editorEnv: "editor-env-config",
      editorEnvStatus: "editor-env-status"
    }
  };

  function byId(id) {
    return document.getElementById(id);
  }

  function setText(id, value) {
    const node = byId(id);
    if (node) node.textContent = value;
  }

  function escapeHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function formatTimestamp(value) {
    if (!value) return "-";
    return String(value).replace("T", " ").replace("Z", "");
  }

  function statusClass(value) {
    const raw = String(value || "").toLowerCase();
    if (["ok", "running", "active", "healthy", "up"].includes(raw)) return "ok";
    if (["warn", "warning", "degraded"].includes(raw)) return "warn";
    return "bad";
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
      }, 260);
    }, 2200);
  }

  async function callApi(url, options) {
    const response = await fetch(url, {
      headers: {
        "Content-Type": "application/json"
      },
      ...(options || {})
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(body || `HTTP ${response.status}`);
    }

    const contentType = response.headers.get("content-type") || "";
    if (contentType.includes("application/json")) return response.json();
    return response.text();
  }

  function mergeConfig(userConfig) {
    const merged = {
      ...DEFAULTS,
      ...(userConfig || {}),
      endpoints: {
        ...DEFAULTS.endpoints,
        ...((userConfig && userConfig.endpoints) || {})
      },
      selectors: {
        ...DEFAULTS.selectors,
        ...((userConfig && userConfig.selectors) || {})
      }
    };
    return merged;
  }

  function validateJsonSource(text) {
    try {
      JSON.parse(text);
      return { ok: true, message: "JSON валиден" };
    } catch (error) {
      return { ok: false, message: `JSON.parse: ${error.message}` };
    }
  }

  function validateEnvSource(text) {
    const lines = String(text || "").split("\n");
    for (let i = 0; i < lines.length; i += 1) {
      const row = lines[i].trim();
      if (!row || row.startsWith("#")) continue;
      if (!row.includes("=")) {
        return { ok: false, message: `Строка ${i + 1}: нет '='` };
      }
      const key = row.split("=", 1)[0].trim();
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
        return { ok: false, message: `Строка ${i + 1}: неверный ключ` };
      }
    }
    return { ok: true, message: "ENV валиден" };
  }

  function createAceEditor(nodeId, mode) {
    if (!window.ace) return null;
    const node = byId(nodeId);
    if (!node) return null;

    const editor = window.ace.edit(nodeId, {
      mode: mode === "env" ? "ace/mode/sh" : "ace/mode/json",
      theme: "ace/theme/textmate",
      fontSize: 13,
      showPrintMargin: false,
      tabSize: 2,
      useSoftTabs: true,
      wrap: false
    });

    editor.session.setUseWorker(false);
    return editor;
  }

  class UIFramework {
    constructor(config) {
      this.config = mergeConfig(config);
      this.editors = new Map();
    }

    async init() {
      this.bindButtons();
      await Promise.all([
        this.loadOverview(),
        this.loadServices(),
        this.loadHealth(),
        this.loadEntities(),
        this.loadTelemetry(),
        this.loadEditors()
      ]);
    }

    bindButtons() {
      const refreshBtn = byId("btn-refresh");
      if (refreshBtn) {
        refreshBtn.addEventListener("click", async () => {
          await Promise.all([this.loadOverview(), this.loadServices(), this.loadHealth()]);
          toast("Данные обновлены");
        });
      }

      const restartAllBtn = byId("btn-restart-all");
      if (restartAllBtn) {
        restartAllBtn.addEventListener("click", async () => {
          try {
            await callApi(this.config.endpoints.restartAll, { method: "POST" });
            toast("Запрошен перезапуск сервисов");
          } catch (error) {
            toast(error.message, true);
          }
        });
      }

      const rebootBtn = byId("btn-reboot");
      if (rebootBtn) {
        rebootBtn.addEventListener("click", async () => {
          try {
            await callApi(this.config.endpoints.rebootHost, { method: "POST" });
            toast("Запрошена перезагрузка устройства");
          } catch (error) {
            toast(error.message, true);
          }
        });
      }

      const refreshTelemetryBtn = byId("btn-refresh-telemetry");
      if (refreshTelemetryBtn) {
        refreshTelemetryBtn.addEventListener("click", async () => {
          await this.loadTelemetry();
          toast("Телеметрия обновлена");
        });
      }

      const saveJsonBtn = byId("btn-save-json");
      if (saveJsonBtn) {
        saveJsonBtn.addEventListener("click", async () => {
          const editor = this.editors.get(this.config.selectors.editorJson);
          if (!editor) return;
          const payload = editor.getValue();
          const validation = validateJsonSource(payload);
          this.renderEditorStatus(this.config.selectors.editorJsonStatus, validation);
          if (!validation.ok) return;

          try {
            await callApi(this.config.endpoints.configJson, {
              method: "PUT",
              body: JSON.stringify({ content: payload })
            });
            toast("JSON конфиг сохранен");
          } catch (error) {
            toast(error.message, true);
          }
        });
      }

      const saveEnvBtn = byId("btn-save-env");
      if (saveEnvBtn) {
        saveEnvBtn.addEventListener("click", async () => {
          const editor = this.editors.get(this.config.selectors.editorEnv);
          if (!editor) return;
          const payload = editor.getValue();
          const validation = validateEnvSource(payload);
          this.renderEditorStatus(this.config.selectors.editorEnvStatus, validation);
          if (!validation.ok) return;

          try {
            await callApi(this.config.endpoints.configEnv, {
              method: "PUT",
              body: JSON.stringify({ content: payload })
            });
            toast("ENV конфиг сохранен");
          } catch (error) {
            toast(error.message, true);
          }
        });
      }
    }

    renderEditorStatus(id, result) {
      const target = byId(id);
      if (!target) return;
      target.textContent = result.message;
      target.classList.remove("ok", "error");
      target.classList.add(result.ok ? "ok" : "error");
    }

    async loadOverview() {
      const target = byId(this.config.selectors.metrics);
      if (!target) return;

      try {
        const data = await callApi(this.config.endpoints.overview);
        const rows = Object.entries(data.metrics || {});
        target.innerHTML = rows.length
          ? rows.map(([key, value]) => `<div class="top-stat"><span>${escapeHtml(key)}</span><strong>${escapeHtml(value)}</strong></div>`).join("")
          : "<p class='hint'>Нет данных</p>";
      } catch (error) {
        target.innerHTML = `<p class='state-bad'>${escapeHtml(error.message)}</p>`;
      }
    }

    async loadServices() {
      const shortTarget = byId(this.config.selectors.services);
      const cardsTarget = byId(this.config.selectors.serviceCards);
      if (!shortTarget && !cardsTarget) return;

      try {
        const data = await callApi(this.config.endpoints.services);
        const items = data.services || [];

        if (shortTarget) {
          shortTarget.innerHTML = items.length
            ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Сервис</th><th>Статус</th></tr></thead><tbody>${items
                .map((row) => {
                  const sClass = statusClass(row.status);
                  return `<tr><td>${escapeHtml(row.name || "-")}</td><td><span class="table-status ${sClass}">${escapeHtml(row.status || "unknown")}</span></td></tr>`;
                })
                .join("")}</tbody></table></div>`
            : "<p class='hint'>Нет сервисов</p>";
        }

        if (cardsTarget) {
          cardsTarget.innerHTML = items.length
            ? items
                .map((row) => {
                  const sClass = statusClass(row.status);
                  return `<div class='device-card'><div class='row'><strong>${escapeHtml(row.name || "-")}</strong><span class='table-status ${sClass}'>${escapeHtml(row.status || "unknown")}</span></div></div>`;
                })
                .join("")
            : "<p class='hint'>Нет сервисов</p>";
        }
      } catch (error) {
        if (shortTarget) shortTarget.innerHTML = `<p class='state-bad'>${escapeHtml(error.message)}</p>`;
        if (cardsTarget) cardsTarget.innerHTML = `<p class='state-bad'>${escapeHtml(error.message)}</p>`;
      }
    }

    async loadHealth() {
      const target = byId(this.config.selectors.health);
      if (!target) return;

      try {
        const data = await callApi(this.config.endpoints.health);
        const checks = data.checks || [];
        target.innerHTML = checks.length
          ? checks
              .map((row) => {
                const sClass = statusClass(row.status);
                return `<div class='device-card'><div class='row'><strong>${escapeHtml(row.name || "-")}</strong><span class='table-status ${sClass}'>${escapeHtml(row.status || "unknown")}</span></div><div class='meta'>${escapeHtml(row.message || "")}</div></div>`;
              })
              .join("")
          : "<p class='hint'>Нет healthcheck данных</p>";
      } catch (error) {
        target.innerHTML = `<p class='state-bad'>${escapeHtml(error.message)}</p>`;
      }
    }

    async loadEntities() {
      const target = byId(this.config.selectors.entities);
      if (!target) return;

      try {
        const data = await callApi(this.config.endpoints.entities);
        const items = data.entities || [];
        target.innerHTML = items.length
          ? items
              .map((item) => {
                const meta = item.meta || {};
                const metaRows = Object.entries(meta)
                  .map(([k, v]) => `<span class='zone-stat'>${escapeHtml(k)}: ${escapeHtml(v)}</span>`)
                  .join("");
                return `<article class='zone-block'><div class='zone-head'><div class='zone-title'>${escapeHtml(item.name || "-")}</div><span class='meta'>${escapeHtml(item.type || "item")}</span></div><div class='zone-stats'>${metaRows}</div></article>`;
              })
              .join("")
          : "<p class='hint'>Сущности не найдены</p>";
      } catch (error) {
        target.innerHTML = `<p class='state-bad'>${escapeHtml(error.message)}</p>`;
      }
    }

    async loadTelemetry() {
      const target = byId(this.config.selectors.telemetry);
      if (!target) return;

      try {
        const data = await callApi(this.config.endpoints.telemetry);
        const records = data.records || [];
        target.innerHTML = records.length
          ? records
              .map((item) => {
                const values = Object.entries(item.values || {})
                  .map(([k, v]) => `<div class='telemetry-micro'><span class='k'>${escapeHtml(k)}</span><strong>${escapeHtml(v)}</strong></div>`)
                  .join("");
                return `<article class='zone-block'><div class='zone-head'><div class='zone-title'>${escapeHtml(item.name || "-" )}</div><span class='meta'>${formatTimestamp(item.timestamp)}</span></div><div class='telemetry-micro-grid'>${values || "<div class='hint'>Нет значений</div>"}</div></article>`;
              })
              .join("")
          : "<p class='hint'>Телеметрия отсутствует</p>";
      } catch (error) {
        target.innerHTML = `<p class='state-bad'>${escapeHtml(error.message)}</p>`;
      }
    }

    async loadEditors() {
      const jsonId = this.config.selectors.editorJson;
      const envId = this.config.selectors.editorEnv;

      const jsonEditor = createAceEditor(jsonId, "json");
      if (jsonEditor) {
        this.editors.set(jsonId, jsonEditor);
        jsonEditor.session.on("change", () => {
          this.renderEditorStatus(this.config.selectors.editorJsonStatus, validateJsonSource(jsonEditor.getValue()));
        });
      }

      const envEditor = createAceEditor(envId, "env");
      if (envEditor) {
        this.editors.set(envId, envEditor);
        envEditor.session.on("change", () => {
          this.renderEditorStatus(this.config.selectors.editorEnvStatus, validateEnvSource(envEditor.getValue()));
        });
      }

      if (jsonEditor) {
        try {
          const jsonData = await callApi(this.config.endpoints.configJson);
          jsonEditor.setValue(jsonData.content || "{}", -1);
          this.renderEditorStatus(this.config.selectors.editorJsonStatus, validateJsonSource(jsonEditor.getValue()));
        } catch (error) {
          this.renderEditorStatus(this.config.selectors.editorJsonStatus, { ok: false, message: error.message });
        }
      }

      if (envEditor) {
        try {
          const envData = await callApi(this.config.endpoints.configEnv);
          envEditor.setValue(envData.content || "", -1);
          this.renderEditorStatus(this.config.selectors.editorEnvStatus, validateEnvSource(envEditor.getValue()));
        } catch (error) {
          this.renderEditorStatus(this.config.selectors.editorEnvStatus, { ok: false, message: error.message });
        }
      }
    }
  }

  window.AdminUIFramework = {
    create: function (config) {
      return new UIFramework(config);
    },
    validateJsonSource,
    validateEnvSource
  };
})();
