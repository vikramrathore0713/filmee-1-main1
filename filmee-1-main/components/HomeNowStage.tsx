import { LiquidCarousel, type LiquidCarouselProps } from './LiquidCarousel';
import '../src/styles/home-now-trending-refinement.css';

export function HomeNowStage({ movies, isLoading, error, onRetry }: Pick<LiquidCarouselProps,
    'movies' | 'isLoading' | 'error' | 'onRetry'>) {
    return (
        <section className="home-now-stage home-filmstrip-stage" aria-label="Trending films">
            <LiquidCarousel
                movies={movies}
                showTrendingLabel
                isLoading={isLoading}
                error={error}
                onRetry={onRetry}
            />
        </section>
    );
}
