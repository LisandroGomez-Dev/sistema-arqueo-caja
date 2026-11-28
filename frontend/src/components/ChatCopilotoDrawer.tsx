import {
  AlertTriangle,
  Camera,
  Check,
  CheckCheck,
  Loader2,
  Mic,
  MicOff,
  Plus,
  Send,
  Shield,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type FormEvent,
} from 'react';
import {
  formatearPesos,
  normalizarEntradaMonetaria,
} from '../lib/formatMoney';
import { prepararImagenComprobante } from '../lib/imagenComprobante';
import {
  calcularSubtotalItem,
  diferenciaDecimalExacta,
  resumirConceptoDesdeItems,
  sumarDecimalesExactos,
} from '../lib/motorItemsIA';
import {
  ApiError,
  consultarAsistenteOperativoIA,
  interpretarMovimientoIA,
  leerComprobanteIA,
  registrarIncidenciaTurno,
  registrarMovimientoTurno,
  type BorradorMovimientoIA,
  type CategoriaIncidencia,
  type CodigoMetodoPago,
  type ItemDetectadoIA,
  type MetadatosComprobanteIA,
  type MovimientoCaja,
  type OrigenCarga,
  type TipoMovimiento,
  type TurnoActivo,
} from '../services/api';

interface SpeechRecognitionAlternativeLocal {
  transcript: string;
}

interface SpeechRecognitionResultLocal {
  isFinal?: boolean;
  0: SpeechRecognitionAlternativeLocal;
}

interface SpeechRecognitionEventLocal {
  resultIndex?: number;
  results: ArrayLike<SpeechRecognitionResultLocal>;
}

interface SpeechRecognitionLocal {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLocal) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLocal;

interface ChatCopilotoDrawerProps {
  abierto: boolean;
  idTurno: string;
  numeroCaja: number;
  onCerrar: () => void;
  onMovimientoConfirmado: (
    movimiento: MovimientoCaja,
    turnoActualizado: TurnoActivo,
  ) => void;
}

interface ItemEditableState {
  id: string;
  descripcion: string;
  cantidadTexto: string;
  precioTexto: string;
  metodo: CodigoMetodoPago | null;
}

interface BorradorEditableState {
  id: string;
  tipo: TipoMovimiento;
  metodo: CodigoMetodoPago;
  montoTexto: string;
  concepto: string;
  confianza: number;
  requiereRevision: boolean;
  advertencia: string | null;
  estado: 'PENDIENTE' | 'CONFIRMADO' | 'DESCARTADO';
  errorConfirmacion: string | null;
}

interface IncidenciaEditableState {
  categoria: CategoriaIncidencia;
  detalle: string;
  estado: 'PENDIENTE_ENVIO' | 'GUARDADA' | 'DESCARTADA';
  guardando: boolean;
  errorGuardado: string | null;
}

interface MensajeChat {
  id: string;
  emisor: 'USUARIO' | 'ASISTENTE';
  texto: string;
  esAlertaFallback?: boolean;
  esFallaSoporte?: boolean;
  imagenPreviewUrl?: string;
  items?: ItemEditableState[];
  borradores?: BorradorEditableState[];
  esPagoMixtoDividido?: boolean;
  metadatosComprobante?: MetadatosComprobanteIA | null;
  posiblesCausas?: string[];
  incidencia?: IncidenciaEditableState;
  origenCarga?: Extract<OrigenCarga, 'IA_VOZ_TEXTO' | 'IA_COMPROBANTE'>;
  metodoPorDefectoItems?: CodigoMetodoPago;
  tipoPorDefectoItems?: TipoMovimiento;
  confianzaBase?: number;
}

const EJEMPLOS_RAPIDOS = [
  'Vendí productos de 1k, 2k y 5k por QR',
  'Vendí pan 2k, leche 1k y carne 5k; pagó 5k QR y resto efectivo',
  'Salió 8500 en efectivo para el sodero',
];

const EJEMPLOS_SOPORTE_24X7 = [
  'Se cortó el posnet con un cobro de $12.500 y al cliente ya le debitó, ¿qué hago?',
  'Me falta efectivo al contar, ¿revisás si cargué alguna transferencia mal?',
  'Transferencia QR figura pendiente hace 15 minutos',
];

const CATEGORIAS_INCIDENCIA: Array<{
  codigo: CategoriaIncidencia;
  etiqueta: string;
}> = [
  { codigo: 'POSNET', etiqueta: 'POSNET / Tarjeta' },
  { codigo: 'QR_PENDIENTE', etiqueta: 'QR / Transferencia' },
  { codigo: 'DESCUADRE', etiqueta: 'Descuadre' },
  { codigo: 'SISTEMA', etiqueta: 'Sistema / Red' },
  { codigo: 'OTRO', etiqueta: 'Otro' },
];

const METODOS_OPCIONES: Array<{
  codigo: CodigoMetodoPago;
  etiqueta: string;
}> = [
  { codigo: 'EFECTIVO', etiqueta: 'Efectivo' },
  { codigo: 'QR_TRANSFERENCIA', etiqueta: 'QR/Transf' },
  { codigo: 'TARJETA', etiqueta: 'Tarjeta' },
];

function etiquetaMetodo(codigo: CodigoMetodoPago): string {
  return (
    METODOS_OPCIONES.find((op) => op.codigo === codigo)?.etiqueta ?? codigo
  );
}

function formatearInputDesdeDecimal(montoDecimal: string): string {
  const [entero = '0', dec = '00'] = montoDecimal.trim().split('.');
  if (dec === '00') return entero;
  return `${entero},${dec}`;
}

function formatearCantidadInput(cantidad: number): string {
  if (Number.isInteger(cantidad)) return String(cantidad);
  return String(Number(cantidad.toFixed(3))).replace('.', ',');
}

function borradorInicialDesdeIA(
  b: BorradorMovimientoIA,
  index: number,
): BorradorEditableState {
  return {
    id: `b-${Date.now()}-${index}`,
    tipo: b.tipo_movimiento,
    metodo: b.codigo_metodo_pago,
    montoTexto:
      b.monto_operacion === '0.00'
        ? ''
        : formatearInputDesdeDecimal(b.monto_operacion),
    concepto: b.concepto_descripcion ?? '',
    confianza: b.confianza,
    requiereRevision: b.requiere_revision,
    advertencia: b.advertencia,
    estado: 'PENDIENTE',
    errorConfirmacion: null,
  };
}

function itemsInicialesDesdeIA(
  items: ItemDetectadoIA[],
  seed: number,
): ItemEditableState[] {
  return items.map((it, idx) => ({
    id: `it-${seed}-${idx}`,
    descripcion: it.descripcion,
    cantidadTexto: formatearCantidadInput(it.cantidad),
    precioTexto: formatearInputDesdeDecimal(it.precio_unitario),
    metodo: it.codigo_metodo_pago,
  }));
}

function obtenerSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function ChatCopilotoDrawer({
  abierto,
  idTurno,
  numeroCaja,
  onCerrar,
  onMovimientoConfirmado,
}: ChatCopilotoDrawerProps) {
  const [mensajes, setMensajes] = useState<MensajeChat[]>([
    {
      id: 'bienvenida',
      emisor: 'ASISTENTE',
      texto: `Hola, estoy listo en Caja #${numeroCaja}. Escribime, dictame uno o varios productos, o subí/pegá (Ctrl+V) una foto de ticket o transferencia para armar el borrador (RN-09).`,
    },
  ]);
  const [entrada, setEntrada] = useState('');
  const [modoChat, setModoChat] = useState<'CARGA' | 'SOPORTE'>('CARGA');
  const [textoParcialVoz, setTextoParcialVoz] = useState('');
  const [consultandoTipo, setConsultandoTipo] = useState<
    'TEXTO_VOZ' | 'COMPROBANTE' | 'SOPORTE' | null
  >(null);
  const consultando = consultandoTipo !== null;
  const [confirmandoKey, setConfirmandoKey] = useState<string | null>(null);
  const [grabandoVoz, setGrabandoVoz] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const finHiloRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLocal | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);

  useEffect(() => {
    if (!abierto) return;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 60);
    return () => window.clearTimeout(timer);
  }, [abierto]);

  useEffect(() => {
    if (!abierto) return;
    finHiloRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [abierto, mensajes, consultando]);

  useEffect(() => {
    if (!abierto) return;
    function manejarEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onCerrar();
      }
    }
    window.addEventListener('keydown', manejarEsc);
    return () => window.removeEventListener('keydown', manejarEsc);
  }, [abierto, onCerrar]);

  async function enviarAlCopiloto(payload: {
    textoMostrar: string;
    texto?: string;
    audio_base64?: string;
    audio_mime_type?: string;
  }) {
    const ahora = Date.now();
    const idUser = `u-${ahora}`;
    setMensajes((prev) => [
      ...prev,
      { id: idUser, emisor: 'USUARIO', texto: payload.textoMostrar },
    ]);
    setConsultandoTipo('TEXTO_VOZ');

    try {
      const res = await interpretarMovimientoIA({
        texto: payload.texto,
        audio_base64: payload.audio_base64,
        audio_mime_type: payload.audio_mime_type,
      });

      const listaBorradores =
        res.borradores && res.borradores.length > 0
          ? res.borradores
          : [res.borrador];
      const listaItems = res.items_detectados ?? [];

      setMensajes((prev) => [
        ...prev,
        {
          id: `a-${ahora + 1}`,
          emisor: 'ASISTENTE',
          texto: res.respuesta_asistente,
          items: itemsInicialesDesdeIA(listaItems, ahora + 1),
          borradores: listaBorradores.map((b, idx) =>
            borradorInicialDesdeIA(b, idx),
          ),
          esPagoMixtoDividido: Boolean(res.es_pago_mixto_dividido),
          metadatosComprobante: res.metadatos_comprobante ?? null,
          origenCarga: 'IA_VOZ_TEXTO',
          metodoPorDefectoItems: listaBorradores[0]?.codigo_metodo_pago ?? 'EFECTIVO',
          tipoPorDefectoItems: listaBorradores[0]?.tipo_movimiento ?? 'INGRESO',
          confianzaBase: listaBorradores[0]?.confianza ?? 0.9,
        },
      ]);
    } catch (err) {
      const esCaidaIA = err instanceof ApiError && err.status === 503;
      const mensajeError =
        err instanceof ApiError
          ? err.message
          : 'No se pudo conectar con el Copiloto IA. Usá la carga rápida manual.';

      setMensajes((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          emisor: 'ASISTENTE',
          texto: mensajeError,
          esAlertaFallback: esCaidaIA || !(err instanceof ApiError),
        },
      ]);
    } finally {
      setConsultandoTipo(null);
    }
  }

  async function procesarArchivoComprobante(file: File) {
    if (consultando) return;
    const nota = entrada.trim();
    const ahora = Date.now();

    let preparada;
    try {
      preparada = await prepararImagenComprobante(file);
    } catch (err) {
      agregarAvisoProximoIssue(
        err instanceof Error
          ? err.message
          : 'No se pudo procesar la imagen seleccionada.',
      );
      return;
    }

    if (nota) {
      setEntrada('');
    }

    setMensajes((prev) => [
      ...prev,
      {
        id: `u-img-${ahora}`,
        emisor: 'USUARIO',
        texto: nota
          ? `📷 ${preparada.nombreArchivo} · "${nota}"`
          : `📷 Comprobante adjunto (${preparada.nombreArchivo})`,
        imagenPreviewUrl: preparada.previewUrl,
      },
    ]);
    setConsultandoTipo('COMPROBANTE');

    try {
      const res = await leerComprobanteIA({
        imagen_base64: preparada.base64,
        mime_type: preparada.mimeType,
        nota_opcional: nota || undefined,
      });

      const listaBorradores =
        res.borradores && res.borradores.length > 0
          ? res.borradores
          : [res.borrador];
      const listaItems = res.items_detectados ?? [];

      setMensajes((prev) => [
        ...prev,
        {
          id: `a-img-${ahora + 1}`,
          emisor: 'ASISTENTE',
          texto: res.respuesta_asistente,
          items: itemsInicialesDesdeIA(listaItems, ahora + 1),
          borradores: listaBorradores.map((b, idx) =>
            borradorInicialDesdeIA(b, idx),
          ),
          esPagoMixtoDividido: Boolean(res.es_pago_mixto_dividido),
          metadatosComprobante: res.metadatos_comprobante ?? null,
          origenCarga: 'IA_COMPROBANTE',
          metodoPorDefectoItems:
            listaBorradores[0]?.codigo_metodo_pago ?? 'EFECTIVO',
          tipoPorDefectoItems: listaBorradores[0]?.tipo_movimiento ?? 'INGRESO',
          confianzaBase: listaBorradores[0]?.confianza ?? 0.9,
        },
      ]);
    } catch (err) {
      const esCaidaIA = err instanceof ApiError && err.status === 503;
      const mensajeError =
        err instanceof ApiError
          ? err.message
          : 'No se pudo leer el comprobante. Usá la carga rápida manual.';

      setMensajes((prev) => [
        ...prev,
        {
          id: `err-img-${Date.now()}`,
          emisor: 'ASISTENTE',
          texto: mensajeError,
          esAlertaFallback: esCaidaIA || !(err instanceof ApiError),
        },
      ]);
    } finally {
      setConsultandoTipo(null);
    }
  }

  function manejarSeleccionArchivo(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      void procesarArchivoComprobante(file);
    }
  }

  function manejarPegarImagen(e: ClipboardEvent<HTMLElement>) {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item && item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          void procesarArchivoComprobante(file);
          return;
        }
      }
    }
  }

  async function enviarConsultaSoporte(consulta: string) {
    const ahora = Date.now();
    setMensajes((prev) => [
      ...prev,
      { id: `u-sop-${ahora}`, emisor: 'USUARIO', texto: `🛡 ${consulta}` },
    ]);
    setConsultandoTipo('SOPORTE');

    try {
      const res = await consultarAsistenteOperativoIA({
        id_turno: idTurno,
        consulta,
      });

      setMensajes((prev) => [
        ...prev,
        {
          id: `a-sop-${ahora + 1}`,
          emisor: 'ASISTENTE',
          texto: res.respuesta_operativa,
          posiblesCausas: res.posibles_causas_descuadre,
          incidencia: res.borrador_incidencia
            ? {
                categoria: res.borrador_incidencia.categoria_incidencia,
                detalle: res.borrador_incidencia.detalle_incidencia,
                estado: 'PENDIENTE_ENVIO',
                guardando: false,
                errorGuardado: null,
              }
            : undefined,
        },
      ]);
    } catch (err) {
      const esCaidaIA = err instanceof ApiError && err.status === 503;
      const mensajeError =
        err instanceof ApiError
          ? err.message
          : 'No se pudo conectar con el Asistente 24/7.';

      setMensajes((prev) => [
        ...prev,
        {
          id: `err-sop-${Date.now()}`,
          emisor: 'ASISTENTE',
          texto: mensajeError,
          esAlertaFallback: esCaidaIA || !(err instanceof ApiError),
          esFallaSoporte: true,
          incidencia: {
            categoria: 'OTRO',
            detalle: consulta,
            estado: 'PENDIENTE_ENVIO',
            guardando: false,
            errorGuardado: null,
          },
        },
      ]);
    } finally {
      setConsultandoTipo(null);
    }
  }

  function actualizarIncidenciaMensaje(
    idMensaje: string,
    patch: Partial<IncidenciaEditableState>,
  ) {
    setMensajes((prev) =>
      prev.map((m) =>
        m.id === idMensaje && m.incidencia
          ? { ...m, incidencia: { ...m.incidencia, ...patch } }
          : m,
      ),
    );
  }

  async function manejarGuardarIncidencia(idMensaje: string) {
    const msg = mensajes.find((m) => m.id === idMensaje);
    const inc = msg?.incidencia;
    if (!inc || inc.estado !== 'PENDIENTE_ENVIO') return;

    const detalleLimpio = inc.detalle.trim();
    if (detalleLimpio.length < 5) {
      actualizarIncidenciaMensaje(idMensaje, {
        errorGuardado:
          'Completá al menos 5 caracteres para guardar el parte de incidencia (RN-10).',
      });
      return;
    }

    actualizarIncidenciaMensaje(idMensaje, {
      guardando: true,
      errorGuardado: null,
    });

    try {
      await registrarIncidenciaTurno(idTurno, {
        categoria_incidencia: inc.categoria,
        detalle_incidencia: detalleLimpio,
      });

      actualizarIncidenciaMensaje(idMensaje, {
        guardando: false,
        estado: 'GUARDADA',
      });
    } catch (err) {
      actualizarIncidenciaMensaje(idMensaje, {
        guardando: false,
        errorGuardado:
          err instanceof ApiError
            ? err.message
            : 'No se pudo guardar el parte de incidencia.',
      });
    }
  }

  function manejarSubmitTexto(e: FormEvent) {
    e.preventDefault();
    const textoLimpio = entrada.trim();
    if (!textoLimpio || consultando) return;
    if (grabandoVoz) {
      recognitionRef.current?.stop();
      setGrabandoVoz(false);
      setTextoParcialVoz('');
    }
    setEntrada('');
    if (modoChat === 'SOPORTE') {
      void enviarConsultaSoporte(textoLimpio);
      return;
    }
    void enviarAlCopiloto({
      textoMostrar: textoLimpio,
      texto: textoLimpio,
    });
  }

  function agregarAvisoProximoIssue(texto: string) {
    setMensajes((prev) => [
      ...prev,
      { id: `info-${Date.now()}`, emisor: 'ASISTENTE', texto },
    ]);
  }

  function manejarToggleVoz() {
    if (grabandoVoz) {
      recognitionRef.current?.stop();
      mediaRecorderRef.current?.stop();
      setGrabandoVoz(false);
      setTextoParcialVoz('');
      return;
    }

    const SpeechCtor = obtenerSpeechRecognitionCtor();
    if (SpeechCtor) {
      const rec = new SpeechCtor();
      rec.lang = 'es-AR';
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      rec.onresult = (event) => {
        const inicio = event.resultIndex ?? 0;
        let nuevosFinales = '';
        let parciales = '';

        for (let i = inicio; i < event.results.length; i += 1) {
          const resultado = event.results[i];
          const texto = resultado?.[0]?.transcript?.trim() ?? '';
          if (!texto) continue;
          if (resultado?.isFinal === false) {
            parciales = parciales ? `${parciales} ${texto}` : texto;
          } else {
            nuevosFinales = nuevosFinales ? `${nuevosFinales} ${texto}` : texto;
          }
        }

        if (nuevosFinales) {
          setEntrada((prev) =>
            prev.trim() ? `${prev.trim()} ${nuevosFinales}` : nuevosFinales,
          );
        }
        setTextoParcialVoz(parciales);
      };
      rec.onerror = () => {
        setGrabandoVoz(false);
        setTextoParcialVoz('');
        agregarAvisoProximoIssue(
          'No se pudo capturar el dictado de voz. Revisá el permiso del micrófono o escribí el movimiento abajo.',
        );
      };
      rec.onend = () => {
        setGrabandoVoz(false);
        setTextoParcialVoz('');
      };

      recognitionRef.current = rec;
      setGrabandoVoz(true);
      setTextoParcialVoz('');
      rec.start();
      return;
    }

    if (navigator.mediaDevices?.getUserMedia) {
      void navigator.mediaDevices
        .getUserMedia({ audio: true })
        .then((stream) => {
          const recorder = new MediaRecorder(stream);
          const chunks: BlobPart[] = [];
          recorder.ondataavailable = (ev) => {
            if (ev.data.size > 0) chunks.push(ev.data);
          };
          recorder.onstop = () => {
            stream.getTracks().forEach((t) => t.stop());
            setGrabandoVoz(false);
            const blob = new Blob(chunks, {
              type: recorder.mimeType || 'audio/webm',
            });
            const reader = new FileReader();
            reader.onloadend = () => {
              const result = String(reader.result ?? '');
              const base64 = result.split(',')[1] ?? '';
              if (base64) {
                void enviarAlCopiloto({
                  textoMostrar: '🎤 Audio dictado en mostrador',
                  audio_base64: base64,
                  audio_mime_type: blob.type || 'audio/webm',
                });
              }
            };
            reader.readAsDataURL(blob);
          };
          mediaRecorderRef.current = recorder;
          setGrabandoVoz(true);
          recorder.start();
        })
        .catch(() => {
          setGrabandoVoz(false);
          agregarAvisoProximoIssue(
            'No se pudo acceder al micrófono. Escribí el movimiento en el campo inferior.',
          );
        });
      return;
    }

    agregarAvisoProximoIssue(
      'Tu navegador no habilita micrófono en esta sesión. Podés escribir el movimiento directamente en el chat.',
    );
  }

  function actualizarBorrador(
    idMensaje: string,
    idBorrador: string,
    patch: Partial<BorradorEditableState>,
  ) {
    setMensajes((prev) =>
      prev.map((m) =>
        m.id === idMensaje && m.borradores
          ? {
              ...m,
              borradores: m.borradores.map((b) =>
                b.id === idBorrador ? { ...b, ...patch } : b,
              ),
            }
          : m,
      ),
    );
  }

  function actualizarItemsYRecalcular(
    idMensaje: string,
    transformar: (itemsActuales: ItemEditableState[]) => ItemEditableState[],
  ) {
    setMensajes((prev) =>
      prev.map((m) => {
        if (m.id !== idMensaje || !m.items || !m.borradores) return m;

        const nuevosItems = transformar(m.items);
        if (m.esPagoMixtoDividido) {
          return { ...m, items: nuevosItems };
        }

        const tieneConfirmados = m.borradores.some(
          (b) => b.estado === 'CONFIRMADO',
        );
        if (tieneConfirmados || nuevosItems.length === 0) {
          return { ...m, items: nuevosItems };
        }

        const metodoDefault =
          m.metodoPorDefectoItems ?? m.borradores[0]?.metodo ?? 'EFECTIVO';
        const tipoDefault =
          m.tipoPorDefectoItems ?? m.borradores[0]?.tipo ?? 'INGRESO';
        const confianzaBase =
          m.confianzaBase ?? m.borradores[0]?.confianza ?? 0.9;

        const ordenMetodos: CodigoMetodoPago[] = [];
        const grupos = new Map<
          CodigoMetodoPago,
          { subtotales: string[]; items: ItemEditableState[] }
        >();

        for (const it of nuevosItems) {
          const metodo = it.metodo ?? metodoDefault;
          if (!grupos.has(metodo)) {
            ordenMetodos.push(metodo);
            grupos.set(metodo, { subtotales: [], items: [] });
          }
          const g = grupos.get(metodo)!;
          const sub = calcularSubtotalItem(it.cantidadTexto, it.precioTexto);
          if (sub) g.subtotales.push(sub);
          g.items.push(it);
        }

        const borradoresRecalculados: BorradorEditableState[] = ordenMetodos.map(
          (metodo, idx) => {
            const g = grupos.get(metodo)!;
            const totalDecimal = sumarDecimalesExactos(g.subtotales);
            const existente = m.borradores?.find(
              (b) => b.metodo === metodo && b.estado === 'PENDIENTE',
            );

            return {
              id: existente?.id ?? `b-rec-${Date.now()}-${idx}`,
              tipo: existente?.tipo ?? tipoDefault,
              metodo,
              montoTexto:
                totalDecimal === '0.00'
                  ? ''
                  : formatearInputDesdeDecimal(totalDecimal),
              concepto: resumirConceptoDesdeItems(
                existente?.tipo ?? tipoDefault,
                g.items,
              ),
              confianza: confianzaBase,
              requiereRevision: confianzaBase < 0.8 || totalDecimal === '0.00',
              advertencia:
                totalDecimal === '0.00'
                  ? 'Revisá el precio o cantidad de los productos.'
                  : null,
              estado: 'PENDIENTE',
              errorConfirmacion: null,
            };
          },
        );

        return {
          ...m,
          items: nuevosItems,
          borradores: borradoresRecalculados,
        };
      }),
    );
  }

  function validarBorradorEditable(b: BorradorEditableState): {
    decimal: string;
    concepto: string;
  } | string {
    const decimal = normalizarEntradaMonetaria(b.montoTexto);
    if (!decimal || decimal.startsWith('-') || decimal === '0.00') {
      return 'Ingresá un importe válido mayor a $ 0,00 (RN-06).';
    }
    const concepto = b.concepto.trim();
    if (b.tipo === 'EGRESO' && !concepto) {
      return 'En todo egreso debés completar un concepto obligatorio (RN-06).';
    }
    return { decimal, concepto };
  }

  async function manejarConfirmarBorrador(
    idMensaje: string,
    idBorrador: string,
  ) {
    const msg = mensajes.find((m) => m.id === idMensaje);
    const borrador = msg?.borradores?.find((b) => b.id === idBorrador);
    if (!borrador || borrador.estado !== 'PENDIENTE') return;

    const validacion = validarBorradorEditable(borrador);
    if (typeof validacion === 'string') {
      actualizarBorrador(idMensaje, idBorrador, {
        errorConfirmacion: validacion,
      });
      return;
    }

    setConfirmandoKey(`${idMensaje}:${idBorrador}`);
    actualizarBorrador(idMensaje, idBorrador, { errorConfirmacion: null });

    try {
      const { movimiento, turno } = await registrarMovimientoTurno(idTurno, {
        tipo_movimiento: borrador.tipo,
        codigo_metodo_pago: borrador.metodo,
        monto_operacion: validacion.decimal,
        concepto_descripcion: validacion.concepto || null,
        origen_carga: msg?.origenCarga ?? 'IA_VOZ_TEXTO',
      });

      onMovimientoConfirmado(movimiento, turno);
      actualizarBorrador(idMensaje, idBorrador, { estado: 'CONFIRMADO' });
    } catch (err) {
      actualizarBorrador(idMensaje, idBorrador, {
        errorConfirmacion:
          err instanceof ApiError
            ? err.message
            : 'No se pudo confirmar el movimiento.',
      });
    } finally {
      setConfirmandoKey(null);
    }
  }

  async function manejarConfirmarTodos(idMensaje: string) {
    const msg = mensajes.find((m) => m.id === idMensaje);
    const pendientes =
      msg?.borradores?.filter((b) => b.estado === 'PENDIENTE') ?? [];
    if (pendientes.length === 0) return;

    const validados: Array<{
      idBorrador: string;
      borrador: BorradorEditableState;
      decimal: string;
      concepto: string;
    }> = [];

    let hayErrores = false;
    for (const b of pendientes) {
      const res = validarBorradorEditable(b);
      if (typeof res === 'string') {
        hayErrores = true;
        actualizarBorrador(idMensaje, b.id, { errorConfirmacion: res });
      } else {
        actualizarBorrador(idMensaje, b.id, { errorConfirmacion: null });
        validados.push({
          idBorrador: b.id,
          borrador: b,
          decimal: res.decimal,
          concepto: res.concepto,
        });
      }
    }

    if (hayErrores) return;

    setConfirmandoKey(`${idMensaje}:ALL`);
    try {
      for (const item of validados) {
        try {
          const { movimiento, turno } = await registrarMovimientoTurno(
            idTurno,
            {
              tipo_movimiento: item.borrador.tipo,
              codigo_metodo_pago: item.borrador.metodo,
              monto_operacion: item.decimal,
              concepto_descripcion: item.concepto || null,
              origen_carga: msg?.origenCarga ?? 'IA_VOZ_TEXTO',
            },
          );
          onMovimientoConfirmado(movimiento, turno);
          actualizarBorrador(idMensaje, item.idBorrador, {
            estado: 'CONFIRMADO',
            errorConfirmacion: null,
          });
        } catch (err) {
          actualizarBorrador(idMensaje, item.idBorrador, {
            errorConfirmacion:
              err instanceof ApiError
                ? err.message
                : 'No se pudo confirmar este movimiento.',
          });
          break;
        }
      }
    } finally {
      setConfirmandoKey(null);
    }
  }

  if (!abierto) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Chat Copiloto IA Operativo 24/7"
    >
      {/* Backdrop semitransparente oscuro */}
      <div
        className="fixed inset-0 bg-slate-950/45 backdrop-blur-[1px] transition-opacity"
        onClick={onCerrar}
      />

      {/* Drawer Derecha -> Izquierda (440px en desktop / 100% móvil) */}
      <aside
        onPaste={manejarPegarImagen}
        className="relative z-10 w-full sm:w-[440px] h-full bg-[#F8FAFC] shadow-[-12px_0_40px_rgba(15,23,42,0.22)] flex flex-col border-l border-slate-200"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={manejarSeleccionArchivo}
          className="hidden"
        />
        {/* Header oscuro (#0F172A) */}
        <header className="shrink-0 bg-[#0F172A] text-white px-5 py-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-9 w-9 rounded-xl bg-indigo-600 flex items-center justify-center shrink-0 shadow-sm">
                <Sparkles className="w-4 h-4 text-white" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-extrabold tracking-tight truncate">
                  Copiloto IA · Operativo 24/7
                </h2>
                <p className="text-[11px] text-slate-300 truncate">
                  gemini-3.5-flash-lite · Solo sugiere (RN-09)
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onCerrar}
              aria-label="Cerrar Copiloto IA"
              className="p-1.5 rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* 3 chips universales 24/7 */}
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={manejarToggleVoz}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                grabandoVoz
                  ? 'bg-rose-600 text-white'
                  : 'bg-indigo-600/30 border border-indigo-400/40 text-indigo-100 hover:bg-indigo-600/50'
              }`}
            >
              <Mic className="w-3 h-3" />
              <span>{grabandoVoz ? 'Detener voz' : 'Cargar por voz'}</span>
            </button>

            <button
              type="button"
              disabled={consultando}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-full bg-slate-800 border border-slate-700 px-3 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-60 cursor-pointer"
            >
              <Camera className="w-3 h-3" />
              <span>Leer ticket</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setModoChat((prev) => {
                  const proximo = prev === 'SOPORTE' ? 'CARGA' : 'SOPORTE';
                  return proximo;
                });
                window.setTimeout(() => inputRef.current?.focus(), 40);
              }}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                modoChat === 'SOPORTE'
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-800 border border-slate-700 text-slate-200 hover:bg-slate-700'
              }`}
            >
              <Shield className="w-3 h-3" />
              <span>Soporte / Incidencia</span>
            </button>
          </div>
        </header>

        {modoChat === 'SOPORTE' && (
          <div className="shrink-0 bg-amber-50 border-b border-amber-200 px-4 py-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-amber-900">
              <span>
                🛡 Modo Asistente Operativo 24/7 (solo lectura · propone Parte de
                Incidencia)
              </span>
              <button
                type="button"
                onClick={() => setModoChat('CARGA')}
                className="text-[11px] font-bold text-amber-800 underline cursor-pointer shrink-0"
              >
                Volver a carga
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {EJEMPLOS_SOPORTE_24X7.map((ej) => (
                <button
                  key={ej}
                  type="button"
                  disabled={consultando}
                  onClick={() => void enviarConsultaSoporte(ej)}
                  className="rounded-lg border border-amber-300 bg-white hover:bg-amber-100/60 px-2.5 py-1 text-[11px] font-medium text-amber-900 transition-colors cursor-pointer text-left"
                >
                  “{ej}”
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Hilo conversacional unificado */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
          {mensajes.length === 1 && (
            <div className="flex flex-wrap gap-1.5">
              {EJEMPLOS_RAPIDOS.map((ej) => (
                <button
                  key={ej}
                  type="button"
                  onClick={() =>
                    void enviarAlCopiloto({ textoMostrar: ej, texto: ej })
                  }
                  className="rounded-xl border border-indigo-200 bg-white hover:bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700 transition-colors cursor-pointer text-left"
                >
                  “{ej}”
                </button>
              ))}
            </div>
          )}

          {mensajes.map((msg) => {
            if (msg.emisor === 'USUARIO') {
              return (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-[#0F172A] text-white px-4 py-2.5 text-sm shadow-sm space-y-2">
                    {msg.imagenPreviewUrl && (
                      <img
                        src={msg.imagenPreviewUrl}
                        alt="Comprobante adjunto"
                        className="max-h-40 w-auto rounded-lg border border-slate-700 bg-white object-contain"
                      />
                    )}
                    <p>{msg.texto}</p>
                  </div>
                </div>
              );
            }

            const borradoresMsg = msg.borradores ?? [];
            const itemsMsg = msg.items ?? [];
            const confianzaMsg =
              borradoresMsg[0]?.confianza ?? msg.confianzaBase ?? null;
            const hayConfirmados = borradoresMsg.some(
              (b) => b.estado === 'CONFIRMADO',
            );
            const pendientes = borradoresMsg.filter(
              (b) => b.estado === 'PENDIENTE',
            );

            const subtotalesItems = itemsMsg
              .map((it) => calcularSubtotalItem(it.cantidadTexto, it.precioTexto))
              .filter((v): v is string => v !== null);
            const totalItemsLive =
              itemsMsg.length > 0 ? sumarDecimalesExactos(subtotalesItems) : null;

            const montosPagosLive = borradoresMsg
              .filter((b) => b.estado !== 'DESCARTADO')
              .map((b) => normalizarEntradaMonetaria(b.montoTexto) ?? '0.00');
            const totalPagosLive =
              borradoresMsg.length > 0
                ? sumarDecimalesExactos(montosPagosLive)
                : null;
            const diferenciaConciliacion =
              totalItemsLive && totalPagosLive && totalItemsLive !== totalPagosLive
                ? diferenciaDecimalExacta(totalItemsLive, totalPagosLive)
                : null;

            return (
              <div key={msg.id} className="flex justify-start">
                <div
                  className={`w-full max-w-[95%] rounded-2xl rounded-tl-sm border p-3.5 shadow-sm space-y-3 ${
                    msg.esAlertaFallback
                      ? 'border-amber-300 bg-amber-50 text-amber-950'
                      : 'border-slate-200 bg-white text-slate-800'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs sm:text-sm leading-relaxed">
                      {msg.texto}
                    </p>
                    {confianzaMsg !== null && borradoresMsg.length > 0 && (
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold font-mono tabular-nums ${
                          confianzaMsg >= 0.8
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-amber-50 text-amber-700 border border-amber-200'
                        }`}
                      >
                        {Math.round(confianzaMsg * 100)}% conf.
                      </span>
                    )}
                  </div>

                  {msg.esAlertaFallback && (
                    <button
                      type="button"
                      onClick={onCerrar}
                      className="rounded-lg bg-amber-600 hover:bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                    >
                      Volver a carga rápida manual
                    </button>
                  )}

                  {msg.metadatosComprobante &&
                    (msg.metadatosComprobante.fecha_detectada ||
                      msg.metadatosComprobante.emisor_o_referencia ||
                      msg.metadatosComprobante.numero_comprobante) && (
                      <div className="flex flex-wrap gap-1.5 text-[11px]">
                        {msg.metadatosComprobante.fecha_detectada && (
                          <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-slate-700">
                            📅 {msg.metadatosComprobante.fecha_detectada}
                          </span>
                        )}
                        {msg.metadatosComprobante.emisor_o_referencia && (
                          <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-slate-700">
                            🧾 {msg.metadatosComprobante.emisor_o_referencia}
                          </span>
                        )}
                        {msg.metadatosComprobante.numero_comprobante && (
                          <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-slate-700">
                            # {msg.metadatosComprobante.numero_comprobante}
                          </span>
                        )}
                      </div>
                    )}

                  {/* Listado verificable y editable de productos (Capa 1 determinística) */}
                  {itemsMsg.length > 0 && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-2.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                          Productos detectados ({itemsMsg.length})
                        </span>
                        {!hayConfirmados && pendientes.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              actualizarItemsYRecalcular(msg.id, (prev) => [
                                ...prev,
                                {
                                  id: `it-extra-${Date.now()}`,
                                  descripcion: `Producto ${prev.length + 1}`,
                                  cantidadTexto: '1',
                                  precioTexto: '0',
                                  metodo: msg.esPagoMixtoDividido
                                    ? null
                                    : (msg.metodoPorDefectoItems ?? 'EFECTIVO'),
                                },
                              ])
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-white hover:bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                            <span>Agregar ítem</span>
                          </button>
                        )}
                      </div>

                      <div className="max-h-56 overflow-y-auto space-y-1.5 pr-0.5">
                        {itemsMsg.map((item) => {
                          const subtotal = calcularSubtotalItem(
                            item.cantidadTexto,
                            item.precioTexto,
                          );
                          const metodoActual =
                            item.metodo ?? msg.metodoPorDefectoItems ?? 'EFECTIVO';

                          return (
                            <div
                              key={item.id}
                              className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 space-y-1"
                            >
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  aria-label="Cantidad producto"
                                  disabled={hayConfirmados}
                                  value={item.cantidadTexto}
                                  onChange={(e) =>
                                    actualizarItemsYRecalcular(msg.id, (prev) =>
                                      prev.map((x) =>
                                        x.id === item.id
                                          ? { ...x, cantidadTexto: e.target.value }
                                          : x,
                                      ),
                                    )
                                  }
                                  className="w-10 h-7 rounded border border-slate-200 px-1 text-center font-mono text-xs font-semibold text-slate-800 outline-none focus:border-indigo-500 disabled:bg-slate-50"
                                  title="Cantidad"
                                />
                                <span className="text-[11px] text-slate-400 font-bold">
                                  ×
                                </span>
                                <input
                                  type="text"
                                  maxLength={120}
                                  aria-label="Descripción producto"
                                  disabled={hayConfirmados}
                                  value={item.descripcion}
                                  onChange={(e) =>
                                    actualizarItemsYRecalcular(msg.id, (prev) =>
                                      prev.map((x) =>
                                        x.id === item.id
                                          ? { ...x, descripcion: e.target.value }
                                          : x,
                                      ),
                                    )
                                  }
                                  className="flex-1 min-w-0 h-7 rounded border border-slate-200 px-2 text-xs text-slate-800 outline-none focus:border-indigo-500 disabled:bg-slate-50"
                                />
                                <div className="flex items-center rounded border border-slate-200 px-1.5 h-7 focus-within:border-indigo-500 bg-white">
                                  <span className="font-mono text-[11px] text-slate-400 mr-0.5">
                                    $
                                  </span>
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    aria-label="Precio unitario"
                                    disabled={hayConfirmados}
                                    value={item.precioTexto}
                                    onChange={(e) =>
                                      actualizarItemsYRecalcular(msg.id, (prev) =>
                                        prev.map((x) =>
                                          x.id === item.id
                                            ? { ...x, precioTexto: e.target.value }
                                            : x,
                                        ),
                                      )
                                    }
                                    className="w-16 font-mono text-xs font-semibold text-slate-900 tabular-nums outline-none bg-transparent disabled:text-slate-500"
                                    title="Precio unitario"
                                  />
                                </div>
                                {!hayConfirmados && itemsMsg.length > 1 && (
                                  <button
                                    type="button"
                                    aria-label="Quitar ítem"
                                    onClick={() =>
                                      actualizarItemsYRecalcular(msg.id, (prev) =>
                                        prev.filter((x) => x.id !== item.id),
                                      )
                                    }
                                    className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                    title="Quitar producto"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>

                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                {!msg.esPagoMixtoDividido ? (
                                  <select
                                    aria-label="Medio de pago del producto"
                                    disabled={hayConfirmados}
                                    value={metodoActual}
                                    onChange={(e) =>
                                      actualizarItemsYRecalcular(msg.id, (prev) =>
                                        prev.map((x) =>
                                          x.id === item.id
                                            ? {
                                                ...x,
                                                metodo: e.target
                                                  .value as CodigoMetodoPago,
                                              }
                                            : x,
                                        ),
                                      )
                                    }
                                    className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 outline-none focus:border-indigo-500 cursor-pointer"
                                  >
                                    {METODOS_OPCIONES.map((op) => (
                                      <option key={op.codigo} value={op.codigo}>
                                        {op.etiqueta}
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <span className="text-[10px] text-slate-500">
                                    Incluido en pago mixto
                                  </span>
                                )}

                                <span className="font-mono font-bold text-slate-700 tabular-nums">
                                  Subtotal:{' '}
                                  {subtotal ? formatearPesos(subtotal) : '—'}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {totalItemsLive && (
                        <div className="flex items-center justify-between pt-1.5 border-t border-slate-200 text-xs">
                          <span className="font-semibold text-slate-600">
                            Total calculado ({itemsMsg.length}{' '}
                            {itemsMsg.length === 1 ? 'ítem' : 'ítems'}):
                          </span>
                          <span className="font-mono text-sm font-extrabold text-slate-900 tabular-nums">
                            {formatearPesos(totalItemsLive)}
                          </span>
                        </div>
                      )}

                      {msg.esPagoMixtoDividido && totalItemsLive && totalPagosLive && (
                        <div
                          className={`rounded-lg border px-2.5 py-1.5 text-[11px] flex items-center justify-between gap-2 ${
                            diferenciaConciliacion
                              ? 'border-amber-300 bg-amber-50 text-amber-900'
                              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          }`}
                        >
                          <span>
                            {diferenciaConciliacion
                              ? `Diferencia vs pagos (${formatearPesos(totalPagosLive)}):`
                              : 'Pagos mixtos conciliados con el listado:'}
                          </span>
                          <span className="font-mono font-bold tabular-nums shrink-0">
                            {diferenciaConciliacion
                              ? formatearPesos(diferenciaConciliacion)
                              : '$ 0,00 dif.'}
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Tarjetas de Borrador Editable inline (1 o N medios de pago · RN-02, RN-09) */}
                  {borradoresMsg.map((borrador, idxBorrador) => (
                    <div
                      key={borrador.id}
                      className={`rounded-xl border-2 border-dashed p-3 space-y-2.5 ${
                        borrador.estado === 'CONFIRMADO'
                          ? 'border-emerald-300 bg-emerald-50/50'
                          : borrador.estado === 'DESCARTADO'
                            ? 'border-slate-200 bg-slate-50 opacity-65'
                            : borrador.requiereRevision
                              ? 'border-amber-400 bg-amber-50/30'
                              : 'border-[#6366F1] bg-indigo-50/20'
                      }`}
                    >
                      {borradoresMsg.length > 1 && (
                        <div className="flex items-center justify-between text-[11px] font-bold text-indigo-700">
                          <span>
                            Movimiento {idxBorrador + 1}/{borradoresMsg.length} ·{' '}
                            {etiquetaMetodo(borrador.metodo)}
                          </span>
                          <span className="font-mono tabular-nums text-slate-500">
                            RN-02
                          </span>
                        </div>
                      )}

                      {borrador.estado === 'CONFIRMADO' ? (
                        <div className="flex items-center justify-between gap-2 text-xs font-semibold text-emerald-800">
                          <span className="flex items-center gap-1.5">
                            <Check className="w-4 h-4 text-emerald-600" />
                            <span>
                              Registrado ({etiquetaMetodo(borrador.metodo)})
                            </span>
                          </span>
                          <span className="font-mono font-bold tabular-nums">
                            {formatearPesos(
                              normalizarEntradaMonetaria(borrador.montoTexto) ??
                                '0.00',
                            )}
                          </span>
                        </div>
                      ) : borrador.estado === 'DESCARTADO' ? (
                        <p className="text-xs font-medium text-slate-500">
                          Borrador descartado (no impactó la caja).
                        </p>
                      ) : (
                        <>
                          {borrador.advertencia && (
                            <div className="flex items-start gap-1.5 rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-[11px] text-amber-800">
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                              <span>{borrador.advertencia}</span>
                            </div>
                          )}

                          {/* Tipo + Método */}
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                actualizarBorrador(msg.id, borrador.id, {
                                  tipo: 'INGRESO',
                                  errorConfirmacion: null,
                                })
                              }
                              className={`h-8 rounded-lg text-[11px] font-bold cursor-pointer ${
                                borrador.tipo === 'INGRESO'
                                  ? 'bg-emerald-600 text-white'
                                  : 'border border-slate-200 bg-white text-slate-600'
                              }`}
                            >
                              + INGRESO
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                actualizarBorrador(msg.id, borrador.id, {
                                  tipo: 'EGRESO',
                                  errorConfirmacion: null,
                                })
                              }
                              className={`h-8 rounded-lg text-[11px] font-bold cursor-pointer ${
                                borrador.tipo === 'EGRESO'
                                  ? 'bg-rose-600 text-white'
                                  : 'border border-slate-200 bg-white text-slate-600'
                              }`}
                            >
                              - EGRESO
                            </button>
                          </div>

                          <div className="grid grid-cols-3 gap-1">
                            {METODOS_OPCIONES.map((op) => (
                              <button
                                key={op.codigo}
                                type="button"
                                onClick={() =>
                                  actualizarBorrador(msg.id, borrador.id, {
                                    metodo: op.codigo,
                                    errorConfirmacion: null,
                                  })
                                }
                                className={`h-7 rounded-lg text-[11px] font-semibold cursor-pointer ${
                                  borrador.metodo === op.codigo
                                    ? 'bg-[#0F172A] text-white'
                                    : 'border border-slate-200 bg-white text-slate-700'
                                }`}
                              >
                                {op.etiqueta}
                              </button>
                            ))}
                          </div>

                          {/* Monto mono */}
                          <div className="flex items-center rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 focus-within:border-indigo-500">
                            <span className="font-mono text-sm font-bold text-slate-500 mr-1">
                              $
                            </span>
                            <input
                              type="text"
                              inputMode="decimal"
                              aria-label="Monto sugerido"
                              value={borrador.montoTexto}
                              onChange={(e) =>
                                actualizarBorrador(msg.id, borrador.id, {
                                  montoTexto: e.target.value,
                                  errorConfirmacion: null,
                                })
                              }
                              placeholder="0,00"
                              className="w-full font-mono text-base font-bold text-slate-900 tabular-nums outline-none bg-transparent"
                            />
                            <span className="font-mono text-[10px] font-semibold text-slate-400">
                              ARS
                            </span>
                          </div>

                          {/* Concepto */}
                          <input
                            type="text"
                            maxLength={300}
                            aria-label="Concepto sugerido"
                            value={borrador.concepto}
                            onChange={(e) =>
                              actualizarBorrador(msg.id, borrador.id, {
                                concepto: e.target.value,
                                errorConfirmacion: null,
                              })
                            }
                            placeholder={
                              borrador.tipo === 'EGRESO'
                                ? 'Motivo del egreso (obligatorio · RN-06)'
                                : 'Concepto (opcional)'
                            }
                            className="w-full h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-800 outline-none focus:border-indigo-500"
                          />

                          {borrador.errorConfirmacion && (
                            <p className="text-[11px] font-medium text-rose-600">
                              {borrador.errorConfirmacion}
                            </p>
                          )}

                          <div className="grid grid-cols-2 gap-2 pt-1">
                            <button
                              type="button"
                              disabled={confirmandoKey !== null}
                              onClick={() =>
                                actualizarBorrador(msg.id, borrador.id, {
                                  estado: 'DESCARTADO',
                                })
                              }
                              className="h-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                            >
                              Descartar
                            </button>
                            <button
                              type="button"
                              disabled={confirmandoKey !== null}
                              onClick={() =>
                                void manejarConfirmarBorrador(
                                  msg.id,
                                  borrador.id,
                                )
                              }
                              className="h-9 rounded-lg bg-[#4F46E5] hover:bg-indigo-700 text-xs font-semibold text-white flex items-center justify-center gap-1.5 disabled:opacity-60 cursor-pointer"
                            >
                              {confirmandoKey === `${msg.id}:${borrador.id}` ? (
                                <>
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  <span>Guardando...</span>
                                </>
                              ) : (
                                <>
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Confirmar</span>
                                </>
                              )}
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  ))}

                  {pendientes.length >= 2 && (
                    <button
                      type="button"
                      disabled={confirmandoKey !== null}
                      onClick={() => void manejarConfirmarTodos(msg.id)}
                      className="w-full h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs font-bold text-white flex items-center justify-center gap-2 shadow-sm disabled:opacity-60 cursor-pointer"
                    >
                      {confirmandoKey === `${msg.id}:ALL` ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Confirmando movimientos...</span>
                        </>
                      ) : (
                        <>
                          <CheckCheck className="w-4 h-4" />
                          <span>Confirmar todos ({pendientes.length})</span>
                        </>
                      )}
                    </button>
                  )}

                  {msg.posiblesCausas && msg.posiblesCausas.length > 0 && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 space-y-1.5">
                      <p className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                        Posibles causas detectadas en tu turno:
                      </p>
                      <ul className="space-y-1 text-xs text-slate-700 list-disc pl-4">
                        {msg.posiblesCausas.map((causa, i) => (
                          <li key={i}>{causa}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Tarjeta inline de Parte de Incidencia (RN-10) */}
                  {msg.incidencia && (
                    <div
                      className={`rounded-xl border-2 border-dashed p-3 space-y-2.5 ${
                        msg.incidencia.estado === 'GUARDADA'
                          ? 'border-emerald-300 bg-emerald-50/50'
                          : msg.incidencia.estado === 'DESCARTADA'
                            ? 'border-slate-200 bg-slate-50 opacity-65'
                            : 'border-[#D97706] bg-amber-50/35'
                      }`}
                    >
                      {msg.incidencia.estado === 'GUARDADA' ? (
                        <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800">
                          <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span>
                            Parte de Incidencia guardado (PENDIENTE para
                            Encargado · RN-10)
                          </span>
                        </div>
                      ) : msg.incidencia.estado === 'DESCARTADA' ? (
                        <p className="text-xs font-medium text-slate-500">
                          Parte de incidencia descartado.
                        </p>
                      ) : (
                        <>
                          <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-amber-800">
                            <span>
                              🛡 Parte de Incidencia · Caja #{numeroCaja} (RN-10)
                            </span>
                            <span className="font-mono text-[10px]">
                              Editable
                            </span>
                          </div>

                          <select
                            aria-label="Categoría de incidencia"
                            value={msg.incidencia.categoria}
                            onChange={(e) =>
                              actualizarIncidenciaMensaje(msg.id, {
                                categoria: e.target.value as CategoriaIncidencia,
                                errorGuardado: null,
                              })
                            }
                            className="w-full h-8 rounded-lg border border-amber-300 bg-white px-2.5 text-xs font-semibold text-slate-800 outline-none focus:border-amber-600"
                          >
                            {CATEGORIAS_INCIDENCIA.map((cat) => (
                              <option key={cat.codigo} value={cat.codigo}>
                                {cat.etiqueta}
                              </option>
                            ))}
                          </select>

                          <textarea
                            rows={3}
                            maxLength={1500}
                            aria-label="Detalle del parte de incidencia"
                            value={msg.incidencia.detalle}
                            onChange={(e) =>
                              actualizarIncidenciaMensaje(msg.id, {
                                detalle: e.target.value,
                                errorGuardado: null,
                              })
                            }
                            placeholder="Describí brevemente lo ocurrido..."
                            className="w-full rounded-lg border border-amber-300 bg-white p-2 text-xs text-slate-800 outline-none focus:border-amber-600 resize-none"
                          />

                          {msg.incidencia.errorGuardado && (
                            <p className="text-[11px] font-medium text-rose-600">
                              {msg.incidencia.errorGuardado}
                            </p>
                          )}

                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              disabled={msg.incidencia.guardando}
                              onClick={() =>
                                actualizarIncidenciaMensaje(msg.id, {
                                  estado: 'DESCARTADA',
                                })
                              }
                              className="h-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                            >
                              Descartar
                            </button>
                            <button
                              type="button"
                              disabled={msg.incidencia.guardando}
                              onClick={() =>
                                void manejarGuardarIncidencia(msg.id)
                              }
                              className="h-9 rounded-lg bg-[#D97706] hover:bg-amber-700 text-xs font-semibold text-white flex items-center justify-center gap-1.5 disabled:opacity-60 cursor-pointer"
                            >
                              {msg.incidencia.guardando ? (
                                <>
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  <span>Guardando...</span>
                                </>
                              ) : (
                                <>
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Guardar Parte</span>
                                </>
                              )}
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {consultando && (
            <div className="flex justify-start">
              <div className="rounded-2xl rounded-tl-sm border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-600 flex items-center gap-2 shadow-sm">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
                <span>
                  {consultandoTipo === 'COMPROBANTE'
                    ? 'Leyendo comprobante con Copiloto IA...'
                    : consultandoTipo === 'SOPORTE'
                      ? 'Consultando Asistente Operativo 24/7...'
                      : 'Analizando con Copiloto IA...'}
                </span>
              </div>
            </div>
          )}

          <div ref={finHiloRef} />
        </div>

        {/* Pill de dictado continuo en vivo */}
        {grabandoVoz && (
          <div className="shrink-0 bg-indigo-50 border-t border-indigo-200 px-3.5 py-2 flex items-center justify-between gap-2 text-xs text-indigo-900">
            <span className="truncate">
              🎤{' '}
              {textoParcialVoz
                ? `"${textoParcialVoz}..."`
                : 'Escuchando... dictá los productos seguidos y tocá Detener o Enviar al terminar.'}
            </span>
            <button
              type="button"
              onClick={manejarToggleVoz}
              className="shrink-0 rounded-md bg-rose-600 hover:bg-rose-700 px-2 py-0.5 text-[11px] font-semibold text-white cursor-pointer"
            >
              Detener
            </button>
          </div>
        )}

        {/* Barra inferior fija */}
        <form
          onSubmit={manejarSubmitTexto}
          className="shrink-0 bg-white border-t border-slate-200 p-3 flex items-center gap-2"
        >
          <input
            ref={inputRef}
            type="text"
            value={entrada}
            onChange={(e) => setEntrada(e.target.value)}
            maxLength={2000}
            disabled={consultando}
            placeholder={
              grabandoVoz
                ? 'Dictando productos...'
                : modoChat === 'SOPORTE'
                  ? 'Describí el problema o consulta de soporte 24/7...'
                  : 'Escribí o dictá al Copiloto IA...'
            }
            className="flex-1 h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white outline-none"
          />

          <button
            type="button"
            disabled={consultando}
            title="Subir foto de ticket o comprobante (también podés pegar con Ctrl+V)"
            onClick={() => fileInputRef.current?.click()}
            className="h-10 w-10 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 flex items-center justify-center disabled:opacity-60 cursor-pointer shrink-0"
            aria-label="Adjuntar foto de ticket"
          >
            <Camera className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={manejarToggleVoz}
            disabled={consultando}
            title={grabandoVoz ? 'Detener micrófono' : 'Dictar por voz continuo'}
            aria-label={grabandoVoz ? 'Detener micrófono' : 'Dictar por voz'}
            className={`h-10 w-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
              grabandoVoz
                ? 'bg-rose-600 text-white animate-pulse'
                : 'border border-slate-200 bg-white hover:bg-slate-50 text-slate-600'
            }`}
          >
            {grabandoVoz ? (
              <MicOff className="w-4 h-4" />
            ) : (
              <Mic className="w-4 h-4" />
            )}
          </button>

          <button
            type="submit"
            disabled={consultando || !entrada.trim()}
            aria-label="Enviar mensaje"
            className="h-10 w-10 rounded-xl bg-[#4F46E5] hover:bg-indigo-700 text-white flex items-center justify-center disabled:opacity-50 transition-colors cursor-pointer shrink-0"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </aside>
    </div>
  );
}
