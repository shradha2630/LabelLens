import { useEffect, useRef, useState } from 'react'
import { analyseLabel, understandIngredients, understandNutrition } from '../api/labelLensApi.js'
import { normalizeExtractionResponse } from '../domain/normalizeExtraction.js'
import { createIngredientUnderstandingLoader } from './ingredientUnderstanding.js'
import { scansForLocalHistory } from './scanPersistence.js'
import { ScanSessionContext } from './scanSessionContext.js'
const HISTORY_KEY = 'labellens.scan-history.v1'
const PREFERENCES_KEY = 'labellens.preferences.v1'

const defaultPreferences = {
  interfaceLanguage: 'English (India)',
  responseLanguage: 'Auto-detect (Match my input)',
  largerText: false,
  reduceMotion: false,
  saveHistory: true
}

function readStorage(key, fallback) {
  try {
    const value = localStorage.getItem(key)
    return value ? JSON.parse(value) : fallback
  } catch {
    return fallback
  }
}

function makeId() {
  return globalThis.crypto?.randomUUID?.() || `scan-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

export function ScanSessionProvider({ children }) {
  const [preferences, setPreferences] = useState(() => ({
    ...defaultPreferences,
    ...readStorage(PREFERENCES_KEY, {})
  }))
  const [scans, setScans] = useState(() => (
    preferences.saveHistory ? readStorage(HISTORY_KEY, []) : []
  ))
  const [captures, setCaptures] = useState({})
  const [currentScanId, setCurrentScanId] = useState(null)
  const [analysisPhase, setAnalysisPhase] = useState('idle')
  const [analysisError, setAnalysisError] = useState('')
  const capturesRef = useRef(captures)

  useEffect(() => {
    capturesRef.current = captures
  }, [captures])

  useEffect(() => () => {
    Object.values(capturesRef.current).forEach(capture => {
      URL.revokeObjectURL(capture.preview)
    })
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(PREFERENCES_KEY, JSON.stringify(preferences))
      if (preferences.saveHistory) {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(scansForLocalHistory(scans)))
      } else {
        localStorage.removeItem(HISTORY_KEY)
      }
    } catch {
      setAnalysisError('Local storage is unavailable. This scan will remain in this session only.')
    }
  }, [preferences, scans])

  function saveCapture(stageId, file) {
    setCaptures(previous => {
      if (previous[stageId]) URL.revokeObjectURL(previous[stageId].preview)
      return {
        ...previous,
        [stageId]: { file, preview: URL.createObjectURL(file) }
      }
    })
    setAnalysisError('')
  }

  function removeCapture(stageId) {
    setCaptures(previous => {
      const current = previous[stageId]
      if (current) URL.revokeObjectURL(current.preview)
      const next = { ...previous }
      delete next[stageId]
      return next
    })
  }

  function clearCaptures() {
    setCaptures(previous => {
      Object.values(previous).forEach(capture => URL.revokeObjectURL(capture.preview))
      return {}
    })
  }

  function resetScanSession() {
    clearCaptures()
    setCurrentScanId(null)
    setAnalysisPhase('idle')
    setAnalysisError('')
  }

  function updateScan(scanId, updater) {
    setScans(previous => previous.map(scan => (
      scan.id === scanId ? updater(scan) : scan
    )))
  }

  async function saveScanCorrections(scanId, extraction) {
    const previous = scans.find(scan => scan.id === scanId)
    if (!previous || previous.isDemo) throw new Error('Only a saved product scan can be corrected.')
    const record = normalizeExtractionResponse({
      data: extraction,
      images_received: previous.imageCount,
      validation_warnings: previous.validationWarnings,
    }, {
      id: previous.id,
      scannedAt: previous.scannedAt,
      imageCount: previous.imageCount,
    })
    const reviewedRecord = {
      ...record,
      saved: previous.saved,
      collections: previous.collections || [],
      ingredientUnderstanding: { status: 'loading', message: 'Refreshing explanations for the reviewed label.' },
      nutritionUnderstanding: { status: 'loading', message: 'Refreshing explanations for the reviewed label.' },
    }
    setScans(current => current.map(scan => scan.id === scanId ? reviewedRecord : scan))

    const ingredientNames = record.ingredients.items.value?.map(item => item.text).filter(Boolean) || []
    const [ingredientResult, nutritionResult] = await Promise.allSettled([
      ingredientNames.length ? understandIngredients(ingredientNames) : Promise.resolve({ status: 'success', ingredient_explanations: [], additive_explanations: [] }),
      understandNutrition(extraction.nutrition || {}),
    ])
    updateScan(scanId, scan => ({
      ...scan,
      ingredientUnderstanding: ingredientResult.status === 'fulfilled'
        ? ingredientResult.value
        : { status: 'unavailable', message: ingredientResult.reason?.message || 'Ingredient explanations are unavailable.' },
      nutritionUnderstanding: nutritionResult.status === 'fulfilled'
        ? nutritionResult.value
        : { status: 'unavailable', message: nutritionResult.reason?.message || 'Nutrition explanations are unavailable.' },
    }))
    return reviewedRecord
  }

  const ingredientUnderstandingLoaderRef = useRef(null)
  if (!ingredientUnderstandingLoaderRef.current) {
    ingredientUnderstandingLoaderRef.current = createIngredientUnderstandingLoader(
      understandIngredients,
      (scanId, ingredientUnderstanding) => updateScan(scanId, scan => ({ ...scan, ingredientUnderstanding })),
    )
  }

  function setNutritionUnderstanding(scanId, nutritionUnderstanding) {
    updateScan(scanId, scan => ({ ...scan, nutritionUnderstanding }))
  }

  function ensureIngredientUnderstanding(scanId, ingredientNames) {
    const scan = scans.find(item => item.id === scanId)
    return ingredientUnderstandingLoaderRef.current(
      scanId,
      ingredientNames,
      scan?.ingredientUnderstanding,
    )
  }

  async function analyseCaptures() {
    if (!Object.keys(captures).length) {
      throw new Error('Capture or upload at least one product image first.')
    }

    setAnalysisError('')
    setAnalysisPhase('sending')

    try {
      const response = await analyseLabel(captures)
      const imageCount = Object.keys(captures).length
      const record = normalizeExtractionResponse(response, {
        id: makeId(),
        scannedAt: new Date().toISOString(),
        imageCount
      })

      setScans(previous => [record, ...previous.filter(scan => scan.id !== record.id)])
      setCurrentScanId(record.id)
      setAnalysisPhase('understanding')

      const ingredientNames = record.ingredients.items.value
        ?.map(item => item.text)
        .filter(name => typeof name === 'string' && name.trim()) ?? []

      if (ingredientNames.length) {
        try {
          const understanding = await understandIngredients(ingredientNames)
          updateScan(record.id, scan => ({
            ...scan,
            ingredientUnderstanding: understanding
          }))
        } catch (error) {
          updateScan(record.id, scan => ({
            ...scan,
            ingredientUnderstanding: {
              status: 'unavailable',
              message: error.message || 'Ingredient explanations are unavailable.'
            }
          }))
        }
      }

      try {
        const nutritionUnderstanding = await understandNutrition(
          record.rawExtraction?.nutrition ?? {}
        )
        setNutritionUnderstanding(record.id, nutritionUnderstanding)
      } catch (error) {
        setNutritionUnderstanding(record.id, {
          status: 'unavailable',
          message: error.message || 'Nutrition explanations are unavailable.'
        })
      }

      setAnalysisPhase('complete')
      return record
    } catch (error) {
      const message = error.message || 'Could not connect to LabelLens. Check the backend.'
      setAnalysisError(message)
      setAnalysisPhase('error')
      throw error
    }
  }

  function updatePreference(key, value) {
    setPreferences(previous => ({ ...previous, [key]: value }))
  }

  function toggleSaved(scanId) {
    updateScan(scanId, scan => ({ ...scan, saved: !scan.saved }))
  }

  function addCollection(scanId, collectionName) {
    const name = collectionName.trim()
    if (!name) return
    updateScan(scanId, scan => ({
      ...scan,
      collections: [...new Set([...(scan.collections || []), name])]
    }))
  }

  function removeCollection(scanId, collectionName) {
    updateScan(scanId, scan => ({
      ...scan,
      collections: (scan.collections || []).filter(name => name !== collectionName)
    }))
  }

  function clearHistory() {
    setScans([])
    setCurrentScanId(null)
    try {
      localStorage.removeItem(HISTORY_KEY)
    } catch {
      setAnalysisError('Could not clear local history from this browser.')
    }
  }

  const value = {
    scans,
    captures,
    currentScanId,
    analysisPhase,
    analysisError,
    preferences,
    saveCapture,
    removeCapture,
    clearCaptures,
    resetScanSession,
    analyseCaptures,
    saveScanCorrections,
    setCurrentScanId,
    updatePreference,
    toggleSaved,
    addCollection,
    removeCollection,
    setNutritionUnderstanding,
    ensureIngredientUnderstanding,
    clearHistory
  }

  return (
    <ScanSessionContext.Provider value={value}>
      {children}
    </ScanSessionContext.Provider>
  )
}
