/**
 * Serper web search, browser half.
 *
 * Gives the web-search-serper row a Configure page in Plugins: the form edits
 * the provider's live settings (endpoint, result count, country, language,
 * credential reference) and stores the Serper API key itself in the credential
 * store through the remote credentials service, so a person rotates a key
 * without touching profile YAML or environment files.
 *
 * This file is served raw as a classic script and registers a factory; every
 * side effect, including React.createElement work, belongs inside it.
 */
window.__ModuleLoader__.load({
	id: "dsh-web-search-serper",
	factory(require) {
		var module = { exports: {} };
		var exports = module.exports;
		const React = require("react");
		const h = React.createElement;
		const primitives = require("@deepseek-ai/dsh-client-ui-primitives");

		/** The row's config namespace: the Loader entry id of web-search-serper. */
		const ROW_NS = "web-search-serper";
		/** The plugins.row.config key: `<bundle package>#<row id>`. */
		const ROW_KEY = "dsh-web-search-serper#web-search-serper";
		/** Credential reference the provider resolves when none is configured. */
		const DEFAULT_REF = "SERPER_API_KEY";
		/** Locale namespace of this page. */
		const NS = "settings.serper";

		const en = {
			description: "Search the web through the Serper Google SERP API.",
			save: "Save", saving: "Saving…", saveFailed: "The deployment did not accept these values; they were left for you to correct.",
			readOnly: "This deployment stores settings read-only.", unavailable: "This plugin is not loaded, so it cannot be configured right now.",
			overridden: "Overridden", reset: "Reset to default", invalidNumber: "Enter a number, or leave blank to use the default.",
			baseURL: "API base URL", baseURLHint: "Serper endpoint base; /search is appended. Default https://google.serper.dev.",
			num: "Results per search", numHint: "An integer from 1 to 100, default 10; a smaller tool limit wins.",
			gl: "Country code", glHint: "Optional two-letter Google country code, for example us or de.",
			hl: "Language code", hlHint: "Optional Google language code, for example en or ru.",
			credentialsTitle: "Serper API key",
			apiKeyHint: "Stored in the credential store, never in configuration. Get a key at serper.dev — the free tier includes 2,500 queries.",
			apiKeyPlaceholder: "Paste the key from serper.dev",
			keyStored: "A key is stored for this reference.",
			keyNotSet: "No key is stored: while it is missing, the web_search tool stays hidden from the model.",
			sourceLabel: "source",
			refLabel: "Reference",
			storeKey: "Store key", removeKey: "Remove", storing: "Storing…", removing: "Removing…",
			keyUpdateFailed: "The credential store refused the change.",
			reveal: "Reveal", hide: "Hide",
			checkBudget: "Check budget", checking: "Checking…", balanceLabel: "Balance", credits: "credits", rateLimitLabel: "Rate limit", perSecond: "per second", budgetFailed: "The balance check failed.",
		};
		const ru = {
			description: "Поиск в интернете через Google SERP API сервиса Serper.",
			save: "Сохранить", saving: "Сохранение…", saveFailed: "Развёртывание не приняло эти значения; они сохранены для исправления.",
			readOnly: "В этом развёртывании параметры доступны только для чтения.", unavailable: "Плагин не загружен, поэтому настроить его сейчас нельзя.",
			overridden: "Переопределено", reset: "Сбросить настройки по умолчанию", invalidNumber: "Введите число или оставьте поле пустым для значения по умолчанию.",
			baseURL: "Базовый URL API", baseURLHint: "База эндпоинта Serper; /search добавляется автоматически. По умолчанию https://google.serper.dev.",
			num: "Результатов на поиск", numHint: "Целое от 1 до 100, по умолчанию 10; меньший лимит инструмента имеет приоритет.",
			gl: "Код страны", glHint: "Необязательный двухбуквенный код страны Google, например us или de.",
			hl: "Код языка", hlHint: "Необязательный код языка Google, например en или ru.",
			credentialsTitle: "API-ключ Serper",
			apiKeyHint: "Хранится в хранилище учётных данных, а не в конфигурации. Получите ключ на serper.dev — бесплатный тариф включает 2 500 запросов.",
			apiKeyPlaceholder: "Вставьте ключ с serper.dev",
			keyStored: "Для этой ссылки сохранён ключ.",
			keyNotSet: "Ключ не сохранён: пока его нет, инструмент web_search скрыт от модели.",
			sourceLabel: "источник",
			refLabel: "Ссылка",
			storeKey: "Сохранить ключ", removeKey: "Удалить", storing: "Сохранение…", removing: "Удаление…",
			keyUpdateFailed: "Хранилище учётных данных отклонило изменение.",
			reveal: "Показать", hide: "Скрыть",
			checkBudget: "Проверить бюджет", checking: "Проверка…", balanceLabel: "Баланс", credits: "кредитов", rateLimitLabel: "Лимит запросов", perSecond: "в секунду", budgetFailed: "Не удалось проверить баланс.",
		};
		const zh = {
			description: "通过 Serper 的 Google SERP API 搜索网页。",
			save: "保存", saving: "保存中…", saveFailed: "部署未接受这些值；已保留供你修改。",
			readOnly: "此部署以只读方式保存设置。", unavailable: "该插件未加载，目前无法配置。",
			overridden: "已覆盖", reset: "恢复默认", invalidNumber: "请填数字；留空表示使用默认值。",
			baseURL: "API 基础 URL", baseURLHint: "Serper 端点基础；自动追加 /search。默认 https://google.serper.dev。",
			num: "每次搜索的结果数", numHint: "1–100 的整数，默认 10；工具自身的较小上限优先。",
			gl: "国家代码", glHint: "可选的两位 Google 国家代码，例如 us 或 de。",
			hl: "语言代码", hlHint: "可选的 Google 语言代码，例如 en 或 zh。",
			credentialsTitle: "Serper API 密钥",
			apiKeyHint: "保存在凭据存储中，而非配置中。可在 serper.dev 获取密钥——免费层含 2,500 次查询。",
			apiKeyPlaceholder: "粘贴来自 serper.dev 的密钥",
			keyStored: "该引用已保存密钥。",
			keyNotSet: "未保存密钥：在保存之前，web_search 工具不会提供给模型。",
			sourceLabel: "来源", refLabel: "引用",
			storeKey: "保存密钥", removeKey: "移除", storing: "保存中…", removing: "移除中…",
			keyUpdateFailed: "凭据存储拒绝了该更改。", reveal: "显示", hide: "隐藏",
			checkBudget: "查询余额", checking: "查询中…", balanceLabel: "余额", credits: "积分", rateLimitLabel: "速率限制", perSecond: "每秒", budgetFailed: "余额查询失败。",
		};
		const ja = {
			description: "Serper の Google SERP API でウェブを検索します。",
			save: "保存", saving: "保存中…", saveFailed: "デプロイがこれらの値を受け付けませんでした。修正のために残されています。",
			readOnly: "このデプロイでは設定は読み取り専用です。", unavailable: "このプラグインは読み込まれていないため、現在設定できません。",
			overridden: "上書き済み", reset: "デフォルトに戻す", invalidNumber: "数値を入力するか、空欄のままにするとデフォルトを使用します。",
			baseURL: "API ベース URL", baseURLHint: "Serper エンドポイントのベース;/search が追加されます。既定 https://google.serper.dev。",
			num: "検索ごとの結果数", numHint: "1〜100 の整数、既定 10。ツール側のより小さい上限が優先されます。",
			gl: "国コード", glHint: "任意の 2 文字の Google 国コード（例: us、de）。",
			hl: "言語コード", hlHint: "任意の Google 言語コード（例: en、ja）。",
			credentialsTitle: "Serper API キー",
			apiKeyHint: "設定ではなくクレデンシャルストアに保存されます。serper.dev でキーを取得できます。無料枠は 2,500 クエリ。",
			apiKeyPlaceholder: "serper.dev のキーを貼り付け",
			keyStored: "この参照にキーが保存されています。",
			keyNotSet: "キーが保存されていません。保存されるまで web_search ツールはモデルに提供されません。",
			sourceLabel: "ソース", refLabel: "参照",
			storeKey: "キーを保存", removeKey: "削除", storing: "保存中…", removing: "削除中…",
			keyUpdateFailed: "クレデンシャルストアが変更を拒否しました。", reveal: "表示", hide: "隠す",
			checkBudget: "残高を確認", checking: "確認中…", balanceLabel: "残高", credits: "クレジット", rateLimitLabel: "レート制限", perSecond: "毎秒", budgetFailed: "残高の確認に失敗しました。",
		};
		const de = {
			description: "Das Web über die Google-SERP-API von Serper durchsuchen.",
			save: "Speichern", saving: "Speichern…", saveFailed: "Die Bereitstellung hat diese Werte nicht akzeptiert; sie wurden zur Korrektur aufbewahrt.",
			readOnly: "Diese Bereitstellung speichert Einstellungen schreibgeschützt.", unavailable: "Dieses Plugin ist nicht geladen und kann derzeit nicht konfiguriert werden.",
			overridden: "Überschrieben", reset: "Auf Standard zurücksetzen", invalidNumber: "Geben Sie eine Zahl ein, oder lassen Sie das Feld leer für den Standardwert.",
			baseURL: "API-Basis-URL", baseURLHint: "Basis des Serper-Endpunkts; /search wird angehängt. Standard https://google.serper.dev.",
			num: "Ergebnisse pro Suche", numHint: "Ganzzahl von 1 bis 100, Standard 10; die kleinere Tool-Grenze gewinnt.",
			gl: "Ländercode", glHint: "Optionaler zweibuchstabiger Google-Ländercode, z. B. us oder de.",
			hl: "Sprachcode", hlHint: "Optionaler Google-Sprachcode, z. B. en oder de.",
			credentialsTitle: "Serper-API-Schlüssel",
			apiKeyHint: "Wird im Credential-Speicher gespeichert, nie in der Konfiguration. Schlüssel auf serper.dev holen — der kostenlose Tarif umfasst 2.500 Anfragen.",
			apiKeyPlaceholder: "Schlüssel von serper.dev einfügen",
			keyStored: "Für diese Referenz ist ein Schlüssel gespeichert.",
			keyNotSet: "Kein Schlüssel gespeichert: Solange keiner vorhanden ist, bleibt das web_search-Werkzeug dem Modell verborgen.",
			sourceLabel: "Quelle", refLabel: "Referenz",
			storeKey: "Schlüssel speichern", removeKey: "Entfernen", storing: "Speichern…", removing: "Entfernen…",
			keyUpdateFailed: "Der Credential-Speicher hat die Änderung abgelehnt.", reveal: "Anzeigen", hide: "Verbergen",
			checkBudget: "Guthaben prüfen", checking: "Prüfen…", balanceLabel: "Guthaben", credits: "Credits", rateLimitLabel: "Rate-Limit", perSecond: "pro Sekunde", budgetFailed: "Die Guthabenprüfung ist fehlgeschlagen.",
		};
		const es = {
			description: "Busque en la web mediante la API SERP de Google de Serper.",
			save: "Guardar", saving: "Guardando…", saveFailed: "El despliegue no aceptó estos valores; se dejaron para que los corrija.",
			readOnly: "Este despliegue guarda los ajustes como solo lectura.", unavailable: "Este complemento no está cargado, así que no se puede configurar ahora.",
			overridden: "Anulado", reset: "Restablecer valores predeterminados", invalidNumber: "Ingrese un número o deje el campo en blanco para usar el predeterminado.",
			baseURL: "URL base de la API", baseURLHint: "Base del endpoint de Serper; se añade /search. Predeterminado https://google.serper.dev.",
			num: "Resultados por búsqueda", numHint: "Entero de 1 a 100, predeterminado 10; el límite menor de la herramienta prevalece.",
			gl: "Código de país", glHint: "Código de país de Google de dos letras, opcional, por ejemplo us o de.",
			hl: "Código de idioma", hlHint: "Código de idioma de Google, opcional, por ejemplo en o es.",
			credentialsTitle: "Clave de API de Serper",
			apiKeyHint: "Se guarda en el almacén de credenciales, nunca en la configuración. Obtenga una clave en serper.dev; el nivel gratuito incluye 2.500 consultas.",
			apiKeyPlaceholder: "Pegue la clave de serper.dev",
			keyStored: "Hay una clave guardada para esta referencia.",
			keyNotSet: "No hay clave guardada: mientras falte, la herramienta web_search permanece oculta para el modelo.",
			sourceLabel: "origen", refLabel: "Referencia",
			storeKey: "Guardar clave", removeKey: "Quitar", storing: "Guardando…", removing: "Quitando…",
			keyUpdateFailed: "El almacén de credenciales rechazó el cambio.", reveal: "Mostrar", hide: "Ocultar",
			checkBudget: "Comprobar saldo", checking: "Comprobando…", balanceLabel: "Saldo", credits: "créditos", rateLimitLabel: "Límite de solicitudes", perSecond: "por segundo", budgetFailed: "La comprobación de saldo falló.",
		};
		const fr = {
			description: "Recherchez sur le web via l'API SERP Google de Serper.",
			save: "Enregistrer", saving: "Enregistrement…", saveFailed: "Le déploiement n'a pas accepté ces valeurs ; elles ont été conservées pour correction.",
			readOnly: "Ce déploiement enregistre les paramètres en lecture seule.", unavailable: "Ce plugin n'est pas chargé et ne peut donc pas être configuré pour le moment.",
			overridden: "Remplacé", reset: "Réinitialiser aux valeurs par défaut", invalidNumber: "Saisissez un nombre ou laissez le champ vide pour la valeur par défaut.",
			baseURL: "URL de base de l'API", baseURLHint: "Base du point de terminaison Serper ; /search est ajouté. Par défaut https://google.serper.dev.",
			num: "Résultats par recherche", numHint: "Entier de 1 à 100, par défaut 10 ; la limite la plus petite de l'outil prime.",
			gl: "Code pays", glHint: "Code pays Google à deux lettres, facultatif, par exemple us ou fr.",
			hl: "Code langue", hlHint: "Code langue Google, facultatif, par exemple en ou fr.",
			credentialsTitle: "Clé d'API Serper",
			apiKeyHint: "Stockée dans le magasin d'identifiants, jamais dans la configuration. Obtenez une clé sur serper.dev — l'offre gratuite inclut 2 500 requêtes.",
			apiKeyPlaceholder: "Collez la clé de serper.dev",
			keyStored: "Une clé est enregistrée pour cette référence.",
			keyNotSet: "Aucune clé enregistrée : tant qu'elle manque, l'outil web_search reste masqué pour le modèle.",
			sourceLabel: "source", refLabel: "Référence",
			storeKey: "Enregistrer la clé", removeKey: "Supprimer", storing: "Enregistrement…", removing: "Suppression…",
			keyUpdateFailed: "Le magasin d'identifiants a refusé la modification.", reveal: "Afficher", hide: "Masquer",
			checkBudget: "Vérifier le solde", checking: "Vérification…", balanceLabel: "Solde", credits: "crédits", rateLimitLabel: "Limite de requêtes", perSecond: "par seconde", budgetFailed: "La vérification du solde a échoué.",
		};
		const pt = {
			description: "Pesquise na web pela API SERP do Google da Serper.",
			save: "Salvar", saving: "Salvando…", saveFailed: "A implantação não aceitou estes valores; eles foram deixados para você corrigir.",
			readOnly: "Esta implantação salva as configurações como somente leitura.", unavailable: "Este plugin não está carregado, portanto não pode ser configurado agora.",
			overridden: "Substituído", reset: "Redefinir para o padrão", invalidNumber: "Digite um número ou deixe em branco para usar o padrão.",
			baseURL: "URL base da API", baseURLHint: "Base do endpoint da Serper; /search é anexado. Padrão https://google.serper.dev.",
			num: "Resultados por pesquisa", numHint: "Inteiro de 1 a 100, padrão 10; o menor limite da ferramenta prevalece.",
			gl: "Código do país", glHint: "Código de país do Google de duas letras, opcional, por exemplo us ou br.",
			hl: "Código do idioma", hlHint: "Código de idioma do Google, opcional, por exemplo en ou pt.",
			credentialsTitle: "Chave de API da Serper",
			apiKeyHint: "Armazenada no repositório de credenciais, nunca na configuração. Obtenha uma chave em serper.dev — o nível gratuito inclui 2.500 consultas.",
			apiKeyPlaceholder: "Cole a chave do serper.dev",
			keyStored: "Há uma chave armazenada para esta referência.",
			keyNotSet: "Nenhuma chave armazenada: enquanto não houver, a ferramenta web_search permanece oculta para o modelo.",
			sourceLabel: "origem", refLabel: "Referência",
			storeKey: "Salvar chave", removeKey: "Remover", storing: "Salvando…", removing: "Removendo…",
			keyUpdateFailed: "O repositório de credenciais recusou a alteração.", reveal: "Revelar", hide: "Ocultar",
			checkBudget: "Verificar saldo", checking: "Verificando…", balanceLabel: "Saldo", credits: "créditos", rateLimitLabel: "Limite de requisições", perSecond: "por segundo", budgetFailed: "A verificação de saldo falhou.",
		};

		/** Form shell labels every SettingsForm expects. */
		function formLabels(t) {
			return { unavailable: t("unavailable"), readOnly: t("readOnly"), saveFailed: t("saveFailed"), save: t("save"), saving: t("saving") };
		}

		/**
		 * Minimal useSyncExternalStore-compatible snapshot store for the credential
		 * reference's describe() state, updated only by the controller.
		 */
		function createCredentialStore() {
			let snapshot = { status: "idle", info: null, error: null };
			const listeners = new Set();
			return {
				getSnapshot: () => snapshot,
				subscribe: listener => { listeners.add(listener); return () => { listeners.delete(listener); }; },
				update: next => { snapshot = next; for (const listener of [...listeners]) listener(); }
			};
		}

		/**
		 * The API key block: shows whether the current credential reference holds a
		 * key, stores a pasted key through the remote credentials service, removes
		 * a stored one, and checks the account's remaining Serper credits through
		 * the plugin's host RPC. Values never round-trip through configuration.
		 */
		function ApiKeySection(props) {
			const { t } = props;
			const cred = props.useSerperCredential(snapshot => snapshot);
			const [value, setValue] = React.useState("");
			const [revealed, setRevealed] = React.useState(false);
			const [busy, setBusy] = React.useState(false);
			const [failure, setFailure] = React.useState(null);
			const [budgetBusy, setBudgetBusy] = React.useState(false);
			const [budget, setBudget] = React.useState(null);
			const [budgetFailure, setBudgetFailure] = React.useState(null);
			const credentialRef = props.credentialRef;
			React.useEffect(() => { props.refreshCredential(credentialRef); }, [credentialRef, props.refreshCredential]);
			const info = cred.status === "ready" ? cred.info : null;
			const canStore = !busy && value.trim().length > 0;
			const canRemove = !busy && info !== null && info.configured === true;
			const store = async () => {
				setBusy(true); setFailure(null);
				const error = await props.storeCredential(credentialRef, value.trim());
				setBusy(false);
				if (error !== undefined) setFailure(error);
				else setValue("");
			};
			const remove = async () => {
				setBusy(true); setFailure(null);
				const error = await props.removeCredential(credentialRef);
				setBusy(false);
				if (error !== undefined) setFailure(error);
			};
			const checkBudget = async () => {
				setBudgetBusy(true); setBudgetFailure(null);
				const response = await props.checkBudget();
				setBudgetBusy(false);
				if (response.ok !== true) { setBudget(null); setBudgetFailure(response.message); return; }
				setBudget(response);
			};
			return h("div", { style: { display: "grid", gap: 8, marginTop: 20 } },
				h("h4", null, t("credentialsTitle")),
				h("p", { style: { margin: 0 } }, t("apiKeyHint")),
				info !== null
					? h("p", { style: { margin: 0 } },
						info.configured === true
							? `${t("keyStored")} (${t("sourceLabel")}: ${typeof info.source === "string" ? info.source : "credential store"})`
							: t("keyNotSet"))
					: null,
				h("p", { style: { margin: 0, fontSize: "0.85em", opacity: 0.8 } }, `${t("refLabel")}: `, h("code", null, credentialRef)),
				h("div", { style: { display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" } },
					h("input", {
						type: revealed ? "text" : "password",
						autoComplete: "new-password",
						value,
						placeholder: t("apiKeyPlaceholder"),
						onChange: event => { setValue(event.target.value); },
						style: { flex: "1 1 240px", minWidth: 200 }
					}),
					h(primitives.Button, { variant: "outline", size: "sm", onClick: () => { setRevealed(!revealed); }, disabled: value.length === 0 }, t(revealed ? "hide" : "reveal")),
					h(primitives.Button, { variant: "primary", size: "sm", onClick: store, disabled: !canStore }, t(busy ? "storing" : "storeKey")),
					h(primitives.Button, { variant: "outline", size: "sm", onClick: remove, disabled: !canRemove }, t(busy ? "removing" : "removeKey"))),
				failure !== null ? h("p", { role: "alert", style: { margin: 0, color: "#c0392b" } }, `${t("keyUpdateFailed")} ${failure}`) : null,
				h("div", { style: { display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" } },
					h(primitives.Button, { variant: "outline", size: "sm", onClick: checkBudget, disabled: budgetBusy }, t(budgetBusy ? "checking" : "checkBudget")),
					budget !== null
						? h("p", { style: { margin: 0 } },
							`${t("balanceLabel")}: ${budget.balance} ${t("credits")}`,
							budget.rateLimit !== undefined ? ` · ${t("rateLimitLabel")}: ${budget.rateLimit} ${t("perSecond")}` : "")
						: null),
				budgetFailure !== null ? h("p", { role: "alert", style: { margin: 0, color: "#c0392b" } }, `${t("budgetFailed")} ${budgetFailure}`) : null);
		}

		/** The row's Configure page: settings form plus the API key block. */
		function SerperCard(props) {
			const { t } = props;
			const state = props.useSerperCard(snapshot => snapshot);
			if (props.view === "summary") return t("description");
			const refText = typeof state.apiKeyEnv?.text === "string" ? state.apiKeyEnv.text.trim() : "";
			const credentialRef = refText.length > 0 ? refText : DEFAULT_REF;
			const field = (key, label, hint, numeric) => h(primitives.SettingsValueField, {
				id: `plugin-config-serper-${key}`,
				label: t(label), hint: t(hint),
				overriddenLabel: t("overridden"), resetLabel: t("reset"), invalidLabel: t("invalidNumber"),
				numeric: numeric === true, disabled: !state.writable,
				...state[key],
				onEdit: text => { props.edit(key, text); },
				onReset: () => { props.resetField(key); }
			});
			return h(primitives.SettingsForm, { labels: formLabels(t), state, onSave: props.save, onDiscard: props.discard },
				field("baseURL", "baseURL", "baseURLHint"),
				field("num", "num", "numHint", true),
				field("gl", "gl", "glHint"),
				field("hl", "hl", "hlHint"),
				h(ApiKeySection, { t, credentialRef, ...props }));
		}

		/**
		 * Owns the settings form over the row's config namespace and the credential
		 * describe state of the currently referenced key.
		 */
		class SerperCardController {
			constructor(ctx, scope) {
				this.ctx = ctx;
				this.form = new primitives.SettingsFormModel(scope, [
					primitives.settingsTextField("baseURL"),
					primitives.settingsNumberField("num"),
					primitives.settingsTextField("gl"),
					primitives.settingsTextField("hl"),
					// Tracked but deliberately not rendered: the credential reference is
					// deployment configuration, set through the row's cordis.patch.yml as a
					// fallback, while the page itself only collects the key value.
					primitives.settingsTextField("apiKeyEnv")
				]);
				this.credential = createCredentialStore();
				this.store = this.form.bind(() => this.projection());
				this.generation = 0;
			}
			/** The form's projected snapshot: shell state plus each field. */
			projection() {
				return {
					...this.form.shell(),
					baseURL: this.form.field("baseURL"),
					num: this.form.field("num"),
					gl: this.form.field("gl"),
					hl: this.form.field("hl"),
					// Tracked but not rendered: feeds the key block's reference line.
					apiKeyEnv: this.form.field("apiKeyEnv")
				};
			}
			/** The credential reference the provider would resolve right now. */
			currentRef() {
				const field = this.form.field("apiKeyEnv");
				const text = typeof field?.text === "string" ? field.text.trim() : "";
				return text.length > 0 ? text : DEFAULT_REF;
			}
			/** Refresh the describe() state of one reference; later calls win. */
			async refreshCredential(ref) {
				const generation = ++this.generation;
				this.credential.update({ status: "loading", info: null, error: null });
				let response;
				try {
					response = await this.ctx.remote.credentials.describe([ref]);
				} catch (error) {
					if (generation === this.generation) this.credential.update({ status: "error", info: null, error: String(error) });
					return;
				}
				if (generation !== this.generation) return;
				if (response.ok !== true) {
					this.credential.update({ status: "error", info: null, error: response.error?.message ?? "describe failed" });
					return;
				}
				const info = response.value?.[ref];
				this.credential.update({ status: "ready", info: info === undefined ? { configured: false } : info, error: null });
			}
			/** Store a key under one reference; returns the failure message or undefined. */
			async storeCredential(ref, value) {
				const response = await this.ctx.remote.credentials.set(ref, value);
				if (response.ok !== true) return response.error?.message ?? "set failed";
				await this.refreshCredential(ref);
				return undefined;
			}
			/** Remove the key stored under one reference; returns the failure message or undefined. */
			async removeCredential(ref) {
				const response = await this.ctx.remote.credentials.unset(ref);
				if (response.ok !== true) return response.error?.message ?? "unset failed";
				await this.refreshCredential(ref);
				return undefined;
			}
			/**
			 * Ask the plugin's host RPC for the account's remaining Serper credits.
			 * The `/account` endpoint costs no credits, so this is free to press.
			 * The method takes no arguments, so the wire carries empty args.
			 * @returns the balance facts, or the refusal message under `message`.
			 */
			async checkBudget() {
				let result;
				try {
					result = await this.ctx.connection.rpc.call("/api", "serperAccount/account", { args: {} });
				} catch (error) {
					return { ok: false, message: String(error) };
				}
				if (result.ok !== true) return { ok: false, message: result.error?.message ?? "the host refused serperAccount/account" };
				return { ok: true, balance: result.value.balance, ...result.value.rateLimit !== undefined ? { rateLimit: result.value.rateLimit } : {} };
			}
			/** Props for the page component: form hooks and credential operations. */
			inject() {
				return {
					hooks: { serperCard: this.store, serperCredential: this.credential },
					...this.form.actions(),
					refreshCredential: ref => { void this.refreshCredential(ref); },
					storeCredential: (ref, value) => this.storeCredential(ref, value),
					removeCredential: ref => this.removeCredential(ref),
					checkBudget: () => this.checkBudget()
				};
			}
			dispose() { this.form.dispose(); }
		}

		/** Client services this page consumes. */
		const inject = ["slots", "locale", "configForms", "remote", "remote.credentials", "connection"];

		function apply(ctx) {
			ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }), "ui-serper: copy dictionaries");
			const card = new SerperCardController(ctx, ctx.configForms.get(ROW_NS));
			ctx.effect(() => () => { card.dispose(); }, "ui-serper: form subscription");
			ctx.effect(() => {
				const refresh = () => { void card.refreshCredential(card.currentRef()); };
				const disposers = [
					ctx.remote.$on("credentials/reference-updated", refresh),
					ctx.on("connection/reset", refresh)
				];
				return () => { for (const dispose of disposers) dispose(); };
			}, "ui-serper: credential invalidations");
			ctx.effect(() => ctx.configForms.whileServed([ROW_NS], () =>
				ctx.slots.inject("plugins.row.config", () => ctx.slots.register({
					name: "plugins.row.config",
					key: ROW_KEY,
					locale: NS,
					inject: () => card.inject()
				}, SerperCard))), "ui-serper: row page");
		}

		exports.apply = apply;
		exports.inject = inject;
		exports.NS = NS;
		return module.exports;
	}
});
