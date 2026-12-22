import { useEffect, useRef } from 'react'
import { StyleSheet, View } from 'react-native'
import PagerView from 'react-native-pager-view'
import type { Car } from '@shared/types'
import { carDisplayName } from '@shared/reminders'
import { haptic } from '../../lib/haptics'
import { useTheme } from '../../theme/ThemeProvider'
import { radius, space } from '../../theme/tokens'
import { CarImage, Plate, Touchable } from '../../ui'

const IMAGE_HEIGHT = 170
// the plate under the car, where a plate is: it moves with its car
const PAGE_HEIGHT = IMAGE_HEIGHT + 40

/**
 * Swipe between cars — a native ViewPager, laid out right-to-left, that goes
 * round: past the last car comes the first again. Each page is the car and
 * its plate under it.
 *
 * The loop is a copy of the last car before the first and of the first after
 * the last; landing on a copy jumps (without animation, once the swipe has
 * settled) to the real page it shows.
 */
export function CarPager({
  cars,
  activeId,
  onChange,
  onPressCar,
}: {
  cars: Car[]
  activeId: string | undefined
  onChange: (id: string) => void
  onPressCar: (id: string) => void
}) {
  const { colors } = useTheme()
  const pager = useRef<PagerView>(null)
  const n = cars.length
  const loop = n > 1
  const index = Math.max(0, cars.findIndex((c) => c.id === activeId))
  const pages = loop ? [cars[n - 1], ...cars, cars[0]] : cars
  const pageOf = (i: number) => (loop ? i + 1 : i)
  const carAt = (page: number) => (loop ? (page - 1 + n) % n : page)
  // the page the pager is on right now (it may be a copy)
  const position = useRef(pageOf(index))

  const lastCount = useRef(n)

  // follow changes that come from elsewhere (another car picked, a car deleted
  // on the web) - but not the swipe that just landed on a copy of this car
  useEffect(() => {
    if (lastCount.current !== n) {
      // a new set of pages: the pager was rebuilt, already on the right page
      lastCount.current = n
      position.current = pageOf(index)
      return
    }
    if (carAt(position.current) === index) return
    position.current = pageOf(index)
    pager.current?.setPageWithoutAnimation(position.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, n])

  return (
    <View>
      <PagerView
        // a new set of pages (a car added or removed) starts over on the right page
        key={n}
        ref={pager}
        style={styles.pager}
        initialPage={pageOf(index)}
        layoutDirection="rtl"
        onPageSelected={(e) => {
          position.current = e.nativeEvent.position
          const car = cars[carAt(e.nativeEvent.position)]
          if (car && car.id !== activeId) {
            haptic.light()
            onChange(car.id)
          }
        }}
        onPageScrollStateChanged={(e) => {
          if (!loop || e.nativeEvent.pageScrollState !== 'idle') return
          // settled on a copy: over to the real page, which looks the same
          if (position.current === 0) position.current = n
          else if (position.current === n + 1) position.current = 1
          else return
          pager.current?.setPageWithoutAnimation(position.current)
        }}
      >
        {pages.map((car, i) => (
          <Touchable
            key={loop && (i === 0 || i === n + 1) ? `copy${i}:${car.id}` : car.id}
            feedback="scale"
            onPress={() => onPressCar(car.id)}
            accessibilityLabel={`${carDisplayName(car)} — פרטי הרכב`}
            style={styles.page}
          >
            <CarImage uri={car.imageUrl} kind={car.imageKind} height={IMAGE_HEIGHT} />
            <Plate plate={car.plate} />
          </Touchable>
        ))}
      </PagerView>
      {loop && (
        <View style={styles.dots}>
          {cars.map((car) => (
            <View
              key={car.id}
              style={[
                styles.dot,
                car.id === activeId ? { width: 20, backgroundColor: colors.brand } : { backgroundColor: colors.outline },
              ]}
            />
          ))}
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  pager: {
    height: PAGE_HEIGHT,
  },
  page: {
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: space.xs,
    borderRadius: radius.card,
  },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: space.xs,
    marginTop: space.sm,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
})
