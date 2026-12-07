package br.com.singlebroker.security;

import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
public class WebRequestConfig implements WebMvcConfigurer {
    private final RequestUserInterceptor requestUserInterceptor;

    public WebRequestConfig(RequestUserInterceptor requestUserInterceptor) {
        this.requestUserInterceptor = requestUserInterceptor;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(requestUserInterceptor).addPathPatterns("/api/**");
    }
}
