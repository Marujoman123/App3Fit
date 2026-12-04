// ======================================================
// 1. FUNÇÃO PRINCIPAL (ROTEADOR GET)
// ======================================================
function doGet(e) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();

    // --- ROTA 1: Listar TODOS os produtos com Estoque Atualizado ---
    if (e.parameter.todosProdutos) {
      var abaProd = ss.getSheetByName("produtos");
      var abaEstoque = ss.getSheetByName("Estoque");

      var dadosProd = abaProd.getDataRange().getValues();
      var dadosEstoque = abaEstoque.getDataRange().getValues();

      // Mapa de estoque: { "Código": Quantidade }
      var mapaEstoque = {};
      for (var i = 1; i < dadosEstoque.length; i++) {
        mapaEstoque[dadosEstoque[i][0].toString()] = dadosEstoque[i][1];
      }

      var listaFinal = [];

      // Percorre os produtos (começa em 1 para pular cabeçalho)
      for (var j = 1; j < dadosProd.length; j++) {
        var cod = dadosProd[j][0].toString();
        var estoqueAtual = mapaEstoque[cod] || 0;

        // FILTRO: Só adiciona à lista se houver estoque
        if (estoqueAtual > 0) {
          listaFinal.push({
            codigo: cod,
            nome: dadosProd[j][1],         // Ajuste se o nome estiver em outra coluna
            kg: dadosProd[j][2],           // Coluna C
            linha: dadosProd[j][6],       // Coluna D (Ajuste conforme sua planilha)
            precoCusto: dadosProd[j][3],
            precoCliente: dadosProd[j][4],  // Coluna E
            precoParceiro: dadosProd[j][5], // Coluna F
            quantidade: estoqueAtual
          });
        }
      }

      return respostaJSON({ status: "success", produtos: listaFinal });
    }


    // --- ROTA 1.B: Listar TODOS os produtos (MESMO ZERADOS) para Encomenda ---
    if (e.parameter.todosProdutosSemFiltro) {
      var abaProd = ss.getSheetByName("produtos");
      var dadosProd = abaProd.getDataRange().getValues();
      var listaCompleta = [];

      // Começa em 1 para pular o cabeçalho
      for (var j = 1; j < dadosProd.length; j++) {
        listaCompleta.push({
          codigo: dadosProd[j][0].toString(),
          nome: dadosProd[j][1],
          kg: dadosProd[j][2],
          linha: dadosProd[j][6],
          precoCusto: dadosProd[j][3],
          precoCliente: dadosProd[j][4],
          precoParceiro: dadosProd[j][5],
          quantidade: 0 // Força 0 pois na encomenda começa zerado
        });
      }
      return respostaJSON({ status: "success", produtos: listaCompleta });
    }

    // --- ROTA 2: Validar Cupom ---
    if (e.parameter.validarCupom) {
      return validarCupom(e.parameter.validarCupom, ss);
    }

    // --- ROTA 3: Buscar Produto Único (Código de Barras) ---
    if (e.parameter.barcode) {
      return buscarProduto(e.parameter.barcode, ss);
    }

    // --- ROTA 4: Login (CPF) ---
    if (e.parameter.cpf) {
      return realizarLogin(e.parameter.cpf, ss);
    }

    // --- ROTA 5: Buscar todas as vendas ---
    if (e.parameter.buscarTodasVendas) {
      var sheetVendas = ss.getSheetByName("Vendas");
      if (!sheetVendas) return respostaJSON({ status: "error", message: "Aba Vendas não encontrada" });
      var dadosVendas = sheetVendas.getDataRange().getValues();
      return respostaJSON({ status: "success", vendas: dadosVendas });
    }

    // --- ROTA 6: Verificar Status do Pagamento na Maquininha ---
    // O token vem das Propriedades do script; qualquer token enviado pelo navegador é ignorado
    if (e.parameter.verificarPagamento) {
      return consultarStatusPagamento(e.parameter.verificarPagamento);
    }

    // --- ROTA 7: Registrar Venda Final (Chamada após aprovação da Point) ---
    if (e.parameter.registrarVendaFinal) {
      var dadosVenda = JSON.parse(e.parameter.registrarVendaFinal);
      return registrarVendaNaPlanilha(dadosVenda);
    }

    return respostaJSON({ status: "error", message: "Rota não encontrada" });

  } catch (err) {
    return respostaJSON({ status: "error", message: err.toString() });
  }
}

// ======================================================
// 2. FUNÇÕES AUXILIARES (LÓGICA DO NEGÓCIO)
// ======================================================

function validarCupom(cupomRecebido, ss) {
  var cupomBuscado = cupomRecebido.toUpperCase().trim();
  var abaParceiros = ss.getSheetByName("Parceiros");
  var dados = abaParceiros.getDataRange().getValues();

  for (var i = 1; i < dados.length; i++) {
    // Índice 0 = CPF, Índice 1 = Nome, Índice 3 = Cupom, Índice 4 = Saldo
    if (dados[i][3].toString().toUpperCase().trim() === cupomBuscado) {
      return respostaJSON({
        status: "success", // Mantemos "success" para o seu fetch reconhecer
        nome: dados[i][1],
        cpf: dados[i][0],
        saldo: dados[i][4],
        mensagem: "Cupom válido"
      });
    }
  }
  return respostaJSON({ status: "not_found", message: "Cupom inválido" });
}

function buscarProduto(barcode, ss) {
  var abaProd = ss.getSheetByName("produtos");
  var dados = abaProd.getDataRange().getValues();

  for (var i = 1; i < dados.length; i++) {
    if (dados[i][0].toString().trim() === barcode.toString().trim()) {
      return respostaJSON({
        status: "success",
        nome: dados[i][1],
        precoCliente: dados[i][4],
        precoParceiro: dados[i][5],
        estoque: dados[i][6]
      });
    }
  }
  return respostaJSON({ status: "not_found" });
}

function realizarLogin(cpfOriginal, ss) {
  var cpf = cpfOriginal.replace(/\D/g, "");

  // Admin não entra direto: o site pede a senha e valida em loginAdmin (doPost)
  if (adminsCadastrados()[cpf]) {
    return respostaJSON({ status: "admin" });
  }

  var abaCli = ss.getSheetByName("Clientes");
  var dadosCli = abaCli.getDataRange().getValues();
  for (var i = 1; i < dadosCli.length; i++) {
    if (dadosCli[i][0].toString().replace(/\D/g, "") === cpf) {
      return respostaJSON({ status: "exists", tipo: "Cliente", nome: dadosCli[i][1] });
    }
  }

  var abaPar = ss.getSheetByName("Parceiros");
  var dadosPar = abaPar.getDataRange().getValues();
  for (var j = 1; j < dadosPar.length; j++) {
    if (dadosPar[j][0].toString().replace(/\D/g, "") === cpf) {
      return respostaJSON({
        status: "exists",
        tipo: "Parceiro",
        nome: dadosPar[j][1],
        cupom: dadosPar[j][3],
        saldo: dadosPar[j][4]
      });
    }
  }
  return respostaJSON({ status: "not_found" });
}

function atualizarEstoque(codProduto, quantidadeVendida, ss) {
  var sheetProdutos = ss.getSheetByName("Estoque");
  if (!sheetProdutos) return;

  var dados = sheetProdutos.getDataRange().getValues();

  for (var i = 1; i < dados.length; i++) {
    // Usamos == para comparar, ou toString() como você fez, para evitar erro de tipo (número vs texto)
    if (dados[i][0].toString() === codProduto.toString()) {

      var estoqueAtual = Number(dados[i][1]) || 0;
      var novoEstoque = estoqueAtual - quantidadeVendida;

      // Ajuste de segurança: Evitar que o estoque fique negativo se você não quiser
      if (novoEstoque < 0) novoEstoque = 0;

      // i + 1 porque o array começa em 0 e a planilha em 1
      // Coluna 2 é a Coluna B (Quantidade)
      sheetProdutos.getRange(i + 1, 2).setValue(novoEstoque);

      // Opcional: Registrar no console para debug do Apps Script
      console.log("Produto: " + codProduto + " | Estoque anterior: " + estoqueAtual + " | Novo: " + novoEstoque);

      return; // Encerra a função após encontrar e atualizar
    }
  }
}

// ======================================================
// 3. FUNÇÃO DE PROCESSAMENTO DE DADOS (POST)
// ======================================================
function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);

    // --- ROTA 1: Gravar a venda final na planilha ---
    if (data.acao === "registrarVendaFinal") {
      return registrarVendaNaPlanilha(data.dados);
    }

    // --- ROTA 1.B: Login de administrador (senha validada aqui, nunca no navegador) ---
    if (data.acao === "loginAdmin") {
      return loginAdmin(data.cpf, data.senha);
    }

    // --- ROTA 2: Cadastro de Novo Cliente ---
    if (data.telefone) {
      var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Clientes");
      sheet.appendRow([
        data.cpf,
        data.nome,
        "'" + data.telefone,
        data.tipo,
        data.saldo
      ]);
      return respostaJSON({ status: "success", message: "Cliente cadastrado com sucesso" });
    }

    // --- ROTA 3: Cobrar na maquininha Point (Orders API) ---
    // Token e maquininha vêm das Propriedades do script; o que o navegador enviar é ignorado
    if (data.config) {
      var valorCentavos = Number.parseInt(data.config.amount, 10);
      // Pegamos o ID da venda do primeiro item do carrinho
      var idVenda = data.itens && data.itens.length > 0 ? data.itens[0]["ID Venda"].toString() : "V" + Date.now();

      if (valorCentavos > 0) {
        return criarCobrancaPoint(valorCentavos, idVenda);
      }
    }

    return respostaJSON({ status: "error", message: "Dados inválidos ou rota desconhecida." });

  } catch (err) {
    console.error("Erro crítico no doPost: " + err.toString());
    return respostaJSON({ status: "error", message: "Erro no Servidor: " + err.toString() });
  }
}

// ======================================================
// SEGREDOS DA MAQUININHA (Configurações do projeto > Propriedades do script)
// MP_TOKEN e MP_DEVICE_ID
// ADMINISTRADORES ficam na aba "Admins" da planilha: CPF | Nome | Senha
// ======================================================
function credenciaisMP() {
  var props = PropertiesService.getScriptProperties();
  var token = props.getProperty("MP_TOKEN");
  var deviceId = props.getProperty("MP_DEVICE_ID");
  if (!token || !deviceId) {
    throw new Error("Configure MP_TOKEN e MP_DEVICE_ID nas Propriedades do script.");
  }
  return { token: token, deviceId: deviceId };
}

// Lê a aba "Admins" (linha 1 = cabeçalho). Devolve { "cpf": { nome, senha } }.
// Nenhuma rota devolve esta aba: a senha só é comparada aqui dentro.
function adminsCadastrados() {
  var aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Admins");
  if (!aba) return {};

  var dados = aba.getDataRange().getValues();
  var admins = {};
  for (var i = 1; i < dados.length; i++) {
    // A planilha pode guardar o CPF como número e perder o zero da frente
    var cpf = String(dados[i][0]).replace(/\D/g, "").padStart(11, "0");
    if (cpf !== "00000000000") {
      admins[cpf] = { nome: dados[i][1], senha: String(dados[i][2]).trim() };
    }
  }
  return admins;
}

// Bloqueia o CPF por 15 minutos após 5 senhas erradas (a senha é curta)
function loginAdmin(cpfOriginal, senha) {
  var cpf = String(cpfOriginal || "").replace(/\D/g, "");
  var cache = CacheService.getScriptCache();
  var chave = "tentativas_admin_" + cpf;
  var tentativas = Number(cache.get(chave)) || 0;

  if (tentativas >= 5) {
    return respostaJSON({ status: "error", message: "Muitas tentativas. Aguarde 15 minutos." });
  }

  var admin = adminsCadastrados()[cpf];

  if (!admin || !admin.senha || String(senha).trim() !== admin.senha) {
    cache.put(chave, String(tentativas + 1), 900);
    return respostaJSON({ status: "error", message: "Senha incorreta!" });
  }

  cache.remove(chave);
  return respostaJSON({ status: "exists", tipo: "Proprietário", nome: admin.nome });
}

// Função auxiliar para responder JSON corretamente
function respostaJSON(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function registrarVendaNaPlanilha(data) {
  const trava = LockService.getScriptLock();
  try {
    trava.waitLock(10000);
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheetVendas = ss.getSheetByName("Vendas");
    var sheetParceiros = ss.getSheetByName("Parceiros");

    var totalSaldoDebitar = 0;
    var totalComissaoCreditar = 0;
    var cpfComprador = data[0]["CPF"].replace(/\D/g, "");
    var cupomUsado = data[0]["cupom"].toUpperCase().trim();

    data.forEach(function (item) {
      var proximoID = "2026" + (sheetVendas.getLastRow() + 1).toString().padStart(4, '0');
      totalSaldoDebitar += parseFloat(item["ValoremSaldo"]) || 0;
      totalComissaoCreditar += parseFloat(item["Valor parceiro"]) || 0;

      sheetVendas.appendRow([
        proximoID, item["Data/Hora"], item["CPF"], item["Nome"],
        item["Tipo"], item["Cod"], item["Produto"], item["Quantidade"], item["Valor Unit"], item["Valor Total Item"],
        item["cupom"], item["ValoremSaldo"], item["ValorPAgo"],
        item["Valor parceiro"], item["Valor liquido"], item["Tipo Pagamento"]
      ]);

      atualizarEstoque(item["Cod"], item["Quantidade"], ss);
    });

    var dadosPar = sheetParceiros.getDataRange().getValues();
    for (var i = 1; i < dadosPar.length; i++) {
      var cpfNaPlanilha = dadosPar[i][0].toString().replace(/\D/g, "");
      var cupomNaPlanilha = dadosPar[i][3].toString().toUpperCase().trim();

      if (totalSaldoDebitar > 0 && cpfNaPlanilha === cpfComprador) {
        var saldoAtual = parseFloat(dadosPar[i][4]) || 0;
        sheetParceiros.getRange(i + 1, 5).setValue(saldoAtual - totalSaldoDebitar);
      }
      if (cupomUsado !== "NENHUM" && cupomNaPlanilha === cupomUsado) {
        var saldoAtualDono = parseFloat(sheetParceiros.getRange(i + 1, 5).getValue()) || 0;
        sheetParceiros.getRange(i + 1, 5).setValue(saldoAtualDono + totalComissaoCreditar);
      }
    }
    trava.releaseLock();
    return respostaJSON({ status: "success", message: "Venda gravada com sucesso" });
  } catch (err) {
    trava.releaseLock();
    return respostaJSON({ status: "error", message: err.toString() });
  }
}

// ======================================================
// 4. INTEGRAÇÃO MERCADO PAGO POINT (ORDERS API)
// Docs: https://www.mercadopago.com.br/developers/pt/docs/mp-point/payment-processing
// ======================================================

var MP_API = "https://api.mercadopago.com";

function tokenMP() {
  var token = PropertiesService.getScriptProperties().getProperty("MP_TOKEN");
  if (!token) throw new Error("Configure MP_TOKEN nas Propriedades do script.");
  return token;
}

function chamarMP(metodo, caminho, corpo, cabecalhosExtras) {
  var headers = { "Authorization": "Bearer " + tokenMP() };
  Object.keys(cabecalhosExtras || {}).forEach(function (k) { headers[k] = cabecalhosExtras[k]; });

  var options = { "method": metodo, "headers": headers, "muteHttpExceptions": true };
  if (corpo) {
    options.contentType = "application/json";
    options.payload = JSON.stringify(corpo);
  }

  var res = UrlFetchApp.fetch(MP_API + caminho, options);
  var texto = res.getContentText();
  var json = {};
  try { json = texto ? JSON.parse(texto) : {}; } catch (e) { json = { message: texto }; }
  return { codigo: res.getResponseCode(), json: json };
}

// Os erros da Orders API vêm como { errors: [{ code, message }] }
function erroMP(json) {
  var e = (json.errors && json.errors[0]) || {};
  return { code: e.code || json.error || "", message: e.message || json.message || "" };
}

// Cria a cobrança na maquininha. O mesmo ID de venda com o mesmo valor reaproveita a
// mesma order (X-Idempotency-Key), então repetir após falha de rede não cobra duas vezes.
function criarCobrancaPoint(valorCentavos, idVenda) {
  var mp = credenciaisMP();
  // external_reference aceita só letras, números, - e _ (máx. 64)
  var referencia = String(idVenda).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64) || ("V" + Date.now());
  var chave = referencia + "-" + valorCentavos;

  // Libera a maquininha se ainda houver uma cobrança anterior abandonada (outra venda ou outro valor)
  var cache = CacheService.getScriptCache();
  var anterior = cache.get("mp_ultima_order");
  if (anterior) {
    var ant = JSON.parse(anterior);
    if (ant.chave !== chave && cancelarOrderPoint(ant.id)) {
      Utilities.sleep(1500);
    }
  }

  var res = chamarMP("post", "/v1/orders", {
    "type": "point",
    "external_reference": referencia,
    "description": "Venda 3FIT " + referencia,
    "expiration_time": "PT5M",
    "transactions": {
      "payments": [{ "amount": (valorCentavos / 100).toFixed(2) }]
    },
    "config": {
      "point": {
        "terminal_id": mp.deviceId,
        "print_on_terminal": "seller_ticket"
      }
    }
  }, { "X-Idempotency-Key": chave });

  if (res.codigo >= 200 && res.codigo < 300 && res.json.id) {
    cache.put("mp_ultima_order", JSON.stringify({ id: res.json.id, chave: chave }), 21600);
    return respostaJSON({ status: "success", intent_id: res.json.id });
  }

  var erro = erroMP(res.json);
  console.error("Erro ao criar order no Mercado Pago (" + res.codigo + "): " + JSON.stringify(res.json));

  if (erro.code === "already_queued_order_for_terminal") {
    return respostaJSON({
      status: "error",
      message: "A maquininha está ocupada com outra cobrança. Cancele no botão VERMELHO da maquininha e tente novamente."
    });
  }
  if (erro.code === "forbidden_checking_terminal_owner") {
    return respostaJSON({ status: "error", message: "Esta maquininha não está vinculada à conta Mercado Pago do token." });
  }
  if (res.codigo === 401) {
    return respostaJSON({ status: "error", message: "Token do Mercado Pago inválido. Verifique MP_TOKEN." });
  }
  return respostaJSON({
    status: "error",
    message: "Erro na Point: " + (erro.message || "Verifique a conexão da máquina.")
  });
}

var MOTIVOS_RECUSA = {
  rejected_by_issuer: "Cartão recusado pelo banco.",
  insufficient_amount: "Saldo ou limite insuficiente.",
  amount_limit_exceeded: "Valor acima do limite do cartão.",
  high_risk: "Pagamento recusado por segurança.",
  card_disabled: "Cartão bloqueado ou desativado.",
  bad_filled_card_data: "Dados do cartão incorretos.",
  max_attempts_exceeded: "Limite de tentativas excedido.",
  required_call_for_authorize: "O cliente precisa autorizar a compra com o banco.",
  canceled_on_terminal: "Pagamento cancelado na maquininha.",
  canceled_by_api: "Cobrança cancelada."
};

var TIPOS_PAGAMENTO = {
  credit_card: "POINT_CREDITO",
  debit_card: "POINT_DEBITO",
  voucher_card: "POINT_VOUCHER",
  qr: "POINT_PIX_QR"
};

// Status da order: created | at_terminal | action_required | processed | failed | canceled | expired | refunded
// Devolve ao app: approved (pago), canceled (encerrado sem pagar) ou pending (ainda na maquininha)
function consultarStatusPagamento(orderId) {
  try {
    if (!/^[A-Za-z0-9]+$/.test(String(orderId))) {
      return respostaJSON({ status: "error", message: "ID de cobrança inválido." });
    }

    var res = chamarMP("get", "/v1/orders/" + orderId);
    if (res.codigo !== 200) {
      return respostaJSON({ status: "error", message: erroMP(res.json).message || ("HTTP " + res.codigo) });
    }

    var order = res.json;
    var pagamento = (order.transactions && order.transactions.payments && order.transactions.payments[0]) || {};
    var detalhe = pagamento.status_detail || order.status_detail || "";

    if (order.status === "processed") {
      var tipo = (pagamento.payment_method && pagamento.payment_method.type) || "";
      return respostaJSON({
        status: "approved",
        raw_status: TIPOS_PAGAMENTO[tipo] || ("POINT_" + (tipo || "PAGO").toUpperCase())
      });
    }

    if (order.status === "failed" || order.status === "canceled" || order.status === "expired" || order.status === "refunded") {
      var mensagem = MOTIVOS_RECUSA[detalhe]
        || (order.status === "expired" ? "A cobrança expirou na maquininha."
          : order.status === "refunded" ? "Pagamento estornado."
          : order.status === "canceled" ? "Pagamento cancelado na maquininha."
          : "Pagamento recusado.");
      return respostaJSON({ status: "canceled", raw_status: order.status.toUpperCase(), message: mensagem });
    }

    if (order.status === "action_required") {
      return respostaJSON({ status: "pending", raw_status: "ACTION_REQUIRED", message: "Confirme a operação na maquininha." });
    }

    // created ou at_terminal: o cliente ainda não pagou
    return respostaJSON({ status: "pending", raw_status: (order.status || "").toUpperCase() });

  } catch (err) {
    return respostaJSON({ status: "error", message: err.toString() });
  }
}

// Cancela uma order que ainda não foi paga. Devolve true se o Mercado Pago aceitou o cancelamento.
// Se a order já estiver na tela da maquininha, o cancelamento é assíncrono (HTTP 202).
function cancelarOrderPoint(orderId) {
  try {
    var res = chamarMP("post", "/v1/orders/" + orderId + "/cancel", null, {
      "X-Idempotency-Key": "cancel-" + orderId,
      "x-allow-cancelable-status": "at_terminal"
    });
    return res.codigo === 200 || res.codigo === 202;
  } catch (e) {
    return false;
  }
}

// ======================================================
// CONFIGURAÇÃO DA MAQUININHA (rodar 1x pelo editor do Apps Script)
// Selecione "configurarMaquininhaPDV" e clique em Executar. Veja o resultado no Registro de execução.
// - Lista as maquininhas da conta
// - Se MP_DEVICE_ID estiver vazio e houver só uma maquininha, grava o ID dela
// - Coloca a maquininha escolhida no modo PDV (necessário para receber cobranças pela API)
// ======================================================
function configurarMaquininhaPDV() {
  var props = PropertiesService.getScriptProperties();
  var res = chamarMP("get", "/terminals/v1/list?limit=50");
  if (res.codigo !== 200) {
    throw new Error("Não consegui listar as maquininhas (" + res.codigo + "): " + JSON.stringify(res.json));
  }

  var terminais = (res.json.data && res.json.data.terminals) || [];
  console.log("Maquininhas encontradas: " + JSON.stringify(terminais, null, 2));
  if (terminais.length === 0) {
    throw new Error("Nenhuma maquininha vinculada. Vincule a Point no app Mercado Pago (associada a uma loja e caixa).");
  }

  var terminalId = props.getProperty("MP_DEVICE_ID");
  if (!terminalId) {
    if (terminais.length > 1) {
      throw new Error("Há mais de uma maquininha. Copie o \"id\" da correta para MP_DEVICE_ID e rode de novo.");
    }
    terminalId = terminais[0].id;
    props.setProperty("MP_DEVICE_ID", terminalId);
    console.log("MP_DEVICE_ID gravado: " + terminalId);
  }

  var terminal = terminais.filter(function (t) { return t.id === terminalId; })[0];
  if (!terminal) {
    throw new Error("MP_DEVICE_ID (" + terminalId + ") não está na lista acima. Corrija a propriedade.");
  }
  if (terminal.operating_mode === "PDV") {
    console.log("Pronto: " + terminalId + " já está no modo PDV.");
    return;
  }

  var setup = chamarMP("patch", "/terminals/v1/setup", {
    "terminals": [{ "id": terminalId, "operating_mode": "PDV" }]
  });
  if (setup.codigo !== 200) {
    throw new Error("Falha ao ativar o modo PDV (" + setup.codigo + "): " + JSON.stringify(setup.json));
  }
  console.log("Modo PDV ativado em " + terminalId + ". Reinicie a maquininha para aplicar.");
}
