from django.urls import include, path

from loans import views

urlpatterns = [
    path('health/', views.health),
    path('api/', include('loans.urls')),
    path('', views.spa_index),
]
