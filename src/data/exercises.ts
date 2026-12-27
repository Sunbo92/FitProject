import type { Exercise } from '../engines/exercises'
import data from './exercises.json'

export const EXERCISES = data as Exercise[]

export const EXERCISE_BY_ID = new Map(EXERCISES.map((exercise) => [exercise.id, exercise]))
