<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { br } from '@bitrix24/b24ui-nuxt/locale'
import MicrophoneOnIcon from '@bitrix24/b24icons-vue/outline/MicrophoneOnIcon'
import AiStarsIcon from '@bitrix24/b24icons-vue/outline/AiStarsIcon'
import TaskIcon from '@bitrix24/b24icons-vue/outline/TaskIcon'
import CalendarIcon from '@bitrix24/b24icons-vue/outline/CalendarIcon'
import CircleCheckIcon from '@bitrix24/b24icons-vue/outline/CircleCheckIcon'
import SearchIcon from '@bitrix24/b24icons-vue/outline/SearchIcon'
import * as api from './api.js'

const { dealId: dealDoCard } = api.lerPlacement()

const tela = ref('carregando') // carregando | escolher | enviar | processando | revisar | salvo
const erro = ref('')
const negocio = ref(null)
const usuario = ref('')

// Envio
const modo = ref('arquivo')
const modos = [
  { label: 'Arquivo de áudio ou transcrição', value: 'arquivo' },
  { label: 'Colar o texto', value: 'texto' }
]
const arquivo = ref(null)
const texto = ref('')
const progressoEnvio = ref(0)
const enviando = ref(false)

// Processamento e revisão
const job = ref(null)
const analise = ref(null)
const tarefasMarcadas = ref([])
const atividadesMarcadas = ref([])
const salvando = ref(false)
const salvo = ref(null)

// Busca de negócio (quando o app abre pelo menu lateral)
const termo = ref('')
const opcoesNegocio = ref([])
const buscando = ref(false)
const escolhido = ref(null)

const ACEITOS = '.mp3,.m4a,.wav,.ogg,.oga,.opus,.webm,.mp4,.aac,.flac,.txt,.md,.vtt,.srt,.docx,audio/*'

const podeAnalisar = computed(() =>
  negocio.value && (modo.value === 'arquivo' ? Boolean(arquivo.value) : texto.value.trim().length >= 80)
)

const camposRevisao = computed(() => {
  const a = analise.value
  if (!a) return []
  return [
    ['Resumo da reunião', a.resumo],
    ['Dor principal', a.dorPrincipal],
    ['Sistema atual', a.sistemaAtual],
    ['Decisor / papel do contato', a.decisor],
    ['Objeções', a.objecoes],
    ['Próximo passo', a.proximoPasso],
    ['Data do próximo passo', formatarData(a.dataProximoPasso)],
    ['Nº de usuários', a.numUsuarios],
    ['Produto de interesse', a.produtoInteresse],
    ['Temperatura', a.temperatura],
    ['Etapa sugerida do funil', a.etapaSugerida]
  ].filter(([, v]) => v !== null && v !== undefined && v !== '')
})

function formatarData (iso) {
  if (!iso) return null
  const [data, hora] = iso.split('T')
  const [a, m, d] = data.split('-')
  return `${d}/${m}/${a}${hora ? ` às ${hora.slice(0, 5)}` : ''}`
}

async function carregar () {
  try {
    const ctx = await api.contexto(dealDoCard)
    usuario.value = ctx.usuario || ''
    if (ctx.negocio) {
      negocio.value = ctx.negocio
      tela.value = 'enviar'
    } else {
      tela.value = 'escolher'
      buscar('')
    }
  } catch (e) {
    erro.value = e.message
    tela.value = dealDoCard ? 'enviar' : 'escolher'
  }
}

let atraso
watch(termo, valor => {
  clearTimeout(atraso)
  atraso = setTimeout(() => buscar(valor), 350)
})

async function buscar (valor) {
  buscando.value = true
  try {
    const { itens } = await api.buscarNegocios(valor)
    opcoesNegocio.value = itens.map(i => ({ label: i.titulo, id: i.id }))
  } catch (e) {
    erro.value = e.message
  } finally {
    buscando.value = false
  }
}

watch(escolhido, item => {
  if (!item) return
  negocio.value = { id: item.id, titulo: item.label }
  erro.value = ''
  tela.value = 'enviar'
})

function trocarNegocio () {
  escolhido.value = null
  negocio.value = null
  tela.value = 'escolher'
}

function rejeitado () {
  erro.value = 'Formato não aceito. Envie áudio (mp3, m4a, wav, ogg) ou transcrição (txt, vtt, srt, docx).'
}

async function analisar () {
  erro.value = ''
  enviando.value = true
  progressoEnvio.value = 0
  try {
    const corpo = { dealId: negocio.value.id }
    if (modo.value === 'arquivo') {
      corpo.uploadId = await api.enviarArquivo(arquivo.value, p => { progressoEnvio.value = Math.round(p * 100) })
    } else {
      corpo.texto = texto.value
    }
    const { jobId } = await api.iniciarAnalise(corpo)
    job.value = { id: jobId, etapa: 'Preparando', progresso: 5 }
    tela.value = 'processando'
    acompanhar()
  } catch (e) {
    erro.value = e.message
  } finally {
    enviando.value = false
  }
}

async function acompanhar () {
  try {
    const r = await api.consultarAnalise(job.value.id)
    job.value = { ...job.value, ...r }
    if (r.status === 'pronto') {
      analise.value = r.analise
      tarefasMarcadas.value = r.analise.tarefas.map(() => true)
      atividadesMarcadas.value = r.analise.atividades.map(() => true)
      tela.value = 'revisar'
      return
    }
    if (r.status === 'erro') {
      erro.value = r.erro
      tela.value = 'enviar'
      return
    }
  } catch (e) {
    if (e.status === 404 || e.status === 401) {
      erro.value = e.message
      tela.value = 'enviar'
      return
    }
  }
  setTimeout(acompanhar, 3000)
}

async function salvar () {
  erro.value = ''
  salvando.value = true
  try {
    const indices = lista => lista.map((v, i) => (v ? i : -1)).filter(i => i >= 0)
    const r = await api.salvarAnalise(job.value.id, {
      tarefas: indices(tarefasMarcadas.value),
      atividades: indices(atividadesMarcadas.value)
    })
    salvo.value = r.salvo
    tela.value = 'salvo'
  } catch (e) {
    erro.value = e.message
  } finally {
    salvando.value = false
  }
}

function recomecar () {
  arquivo.value = null
  texto.value = ''
  analise.value = null
  job.value = null
  salvo.value = null
  erro.value = ''
  tela.value = negocio.value ? 'enviar' : 'escolher'
}

onMounted(() => {
  api.ajustarAltura()
  carregar()
})
</script>

<template>
  <B24App :locale="br">
    <main class="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4">
      <!-- Negócio em foco -->
      <div v-if="negocio" class="flex items-center justify-between gap-3">
        <div class="min-w-0">
          <p class="text-legend text-sm">Reunião do negócio</p>
          <p class="text-label truncate text-lg font-medium">{{ negocio.titulo }}</p>
        </div>
        <B24Button
          v-if="!dealDoCard && (tela === 'enviar')"
          label="Trocar negócio"
          color="air-tertiary-no-accent"
          size="sm"
          @click="trocarNegocio"
        />
      </div>

      <B24Alert
        v-if="erro"
        color="air-primary-alert"
        :title="erro"
        :close="true"
        @update:open="erro = ''"
      />

      <!-- Carregando -->
      <B24Card v-if="tela === 'carregando'">
        <div class="flex flex-col gap-3">
          <B24Skeleton class="h-5 w-1/2" />
          <B24Skeleton class="h-32 w-full" />
        </div>
      </B24Card>

      <!-- Escolher negócio (menu lateral) -->
      <B24Card v-else-if="tela === 'escolher'">
        <div class="flex flex-col gap-3">
          <p class="text-label text-base font-medium">De qual negócio é a reunião?</p>
          <B24InputMenu
            v-model="escolhido"
            v-model:search-term="termo"
            :items="opcoesNegocio"
            :loading="buscando"
            :icon="SearchIcon"
            ignore-filter
            placeholder="Digite o nome do negócio"
            :b24ui="{ root: 'w-full' }"
          />
          <p class="text-description text-sm">Dica: abra o app pela aba “Reunião IA” dentro do negócio e ele já vem escolhido.</p>
        </div>
      </B24Card>

      <!-- Enviar a reunião -->
      <B24Card v-else-if="tela === 'enviar'">
        <div class="flex flex-col gap-4">
          <B24Tabs v-model="modo" :items="modos" :content="false" class="w-full" />

          <B24FileUpload
            v-if="modo === 'arquivo'"
            v-model="arquivo"
            :accept="ACEITOS"
            :icon="MicrophoneOnIcon"
            label="Solte aqui a gravação ou a transcrição da reunião"
            description="Áudio: mp3, m4a, wav, ogg (até 500 MB). Texto: txt, vtt, srt, docx."
            layout="list"
            class="min-h-44 w-full"
            @reject="rejeitado"
          />

          <B24Textarea
            v-else
            v-model="texto"
            :rows="10"
            autoresize
            placeholder="Cole aqui a transcrição ou as anotações da reunião"
            class="w-full"
          />

          <div class="flex flex-col gap-2">
            <B24Button
              :label="enviando ? `Enviando… ${progressoEnvio}%` : 'Analisar reunião'"
              :icon="AiStarsIcon"
              color="air-primary-success"
              size="lg"
              block
              :loading="enviando"
              :disabled="!podeAnalisar || enviando"
              @click="analisar"
            />
            <B24Progress v-if="enviando && modo === 'arquivo'" v-model="progressoEnvio" size="sm" />
          </div>
        </div>
      </B24Card>

      <!-- Processando -->
      <B24Card v-else-if="tela === 'processando'">
        <div class="flex flex-col gap-3 py-2">
          <p class="text-label text-base font-medium">{{ job?.etapa }}…</p>
          <B24Progress :model-value="job?.progresso || 5" />
          <p class="text-description text-sm">
            Pode levar alguns minutos em reuniões longas. Mantenha esta aba aberta.
          </p>
        </div>
      </B24Card>

      <!-- Revisar antes de salvar -->
      <template v-else-if="tela === 'revisar' && analise">
        <B24Card>
          <template #header>
            <p class="text-label text-base font-medium">O que vai para o negócio</p>
          </template>
          <dl class="flex flex-col gap-3">
            <div v-for="[rotulo, valor] in camposRevisao" :key="rotulo">
              <dt class="text-legend text-xs">{{ rotulo }}</dt>
              <dd class="text-label text-sm whitespace-pre-line">{{ valor }}</dd>
            </div>
          </dl>
        </B24Card>

        <B24Card v-if="analise.tarefas.length">
          <template #header>
            <div class="flex items-center gap-2">
              <TaskIcon class="size-5 text-description" />
              <p class="text-label text-base font-medium">Tarefas</p>
            </div>
          </template>
          <div class="flex flex-col gap-3">
            <B24Checkbox
              v-for="(t, i) in analise.tarefas"
              :key="'t' + i"
              v-model="tarefasMarcadas[i]"
              :label="t.titulo"
              :description="`Prazo: ${t.prazo ? formatarData(t.prazo) : 'em 2 dias úteis'}${t.descricao ? ' · ' + t.descricao : ''}`"
            />
          </div>
        </B24Card>

        <B24Card v-if="analise.atividades.length">
          <template #header>
            <div class="flex items-center gap-2">
              <CalendarIcon class="size-5 text-description" />
              <p class="text-label text-base font-medium">Próximos passos</p>
            </div>
          </template>
          <div class="flex flex-col gap-3">
            <B24Checkbox
              v-for="(a, i) in analise.atividades"
              :key="'a' + i"
              v-model="atividadesMarcadas[i]"
              :label="`${a.tipo}: ${a.titulo}`"
              :description="`${a.dataHora ? formatarData(a.dataHora) : 'Próximo dia útil às 10:00'}${a.descricao ? ' · ' + a.descricao : ''}`"
            />
          </div>
        </B24Card>

        <div class="flex flex-col gap-2 sm:flex-row">
          <B24Button
            label="Salvar no negócio"
            :icon="CircleCheckIcon"
            color="air-primary-success"
            size="lg"
            class="sm:flex-1"
            block
            :loading="salvando"
            @click="salvar"
          />
          <B24Button
            label="Descartar"
            color="air-secondary-no-accent"
            size="lg"
            :disabled="salvando"
            @click="recomecar"
          />
        </div>
      </template>

      <!-- Salvo -->
      <template v-else-if="tela === 'salvo' && salvo">
        <B24Alert
          color="air-primary-success"
          :icon="CircleCheckIcon"
          title="Reunião registrada no negócio"
          :description="[
            salvo.campos ? `${salvo.campos} campos preenchidos` : null,
            salvo.comentario ? 'resumo na linha do tempo' : null,
            salvo.tarefas ? `${salvo.tarefas} tarefa(s) criada(s)` : null,
            salvo.atividades ? `${salvo.atividades} próximo(s) passo(s) agendado(s)` : null
          ].filter(Boolean).join(' · ')"
        />
        <B24Alert
          v-if="salvo.falhas?.length"
          color="air-primary-warning"
          title="Algumas partes não foram salvas"
          :description="salvo.falhas.map(f => `${f.titulo || f.etapa}: ${f.erro}`).join(' · ')"
        />
        <p class="text-description text-sm">Atualize o card do negócio para ver as mudanças.</p>
        <B24Button label="Analisar outra reunião" color="air-secondary-no-accent" @click="recomecar" />
      </template>
    </main>
  </B24App>
</template>
